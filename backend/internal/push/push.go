// Package push tells readers on their phone that something they follow has a new
// chapter. It works through the push service of the reader's own browser, so it needs
// no app and no account anywhere else.
package push

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"log"
	"net/http"
	"net/url"
	"path"
	"strings"
	"sync"
	"time"

	"aetha-backend/internal/repository"

	webpush "github.com/SherClockHolmes/webpush-go"
)

type Store interface {
	Setting(ctx context.Context, key, value string) (string, error)
	TakePending(ctx context.Context, limit int) ([]repository.PushNotice, error)
	Delete(ctx context.Context, endpoint string) error
}

type Service struct {
	PublicKey string

	store      Store
	privateKey string
	contact    string
	client     *http.Client
}

const (
	keySetting  = "push_keys"
	batch       = 1000
	parallel    = 8
	keepForSecs = 24 * 60 * 60 // a phone that is off for a day has missed it
)

// New loads the site's signing key, making one the first time.
func New(ctx context.Context, store Store, siteURL string) (*Service, error) {
	pair, err := store.Setting(ctx, keySetting, "")
	if err == nil && pair == "" {
		private, public, keyErr := webpush.GenerateVAPIDKeys()
		if keyErr != nil {
			return nil, keyErr
		}
		pair, err = store.Setting(ctx, keySetting, private+" "+public)
	}
	if err != nil {
		return nil, err
	}
	private, public, _ := strings.Cut(pair, " ")
	return &Service{
		PublicKey: public, store: store, privateKey: private, contact: siteURL,
		client: &http.Client{
			Timeout: 10 * time.Second,
			// The address was checked; do not let the answer lead somewhere else.
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
	}, nil
}

// AllowedEndpoint accepts only the push services of the known browsers. The address
// comes from the visitor, and the server must not call whatever it is given.
func AllowedEndpoint(endpoint string) bool {
	u, err := url.Parse(endpoint)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" || len(endpoint) > 1000 {
		return false
	}
	switch host := strings.ToLower(u.Host); host {
	case "fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com":
		return true
	default:
		return strings.HasSuffix(host, ".notify.windows.com") || strings.HasSuffix(host, ".push.apple.com")
	}
}

// ValidKeys checks the two keys a browser makes for a subscription.
func ValidKeys(p256dh, auth string) bool {
	size := func(key string) int {
		raw, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(key, "="))
		if err != nil {
			return 0
		}
		return len(raw)
	}
	return size(p256dh) == 65 && size(auth) == 16
}

// Run sends waiting notices for as long as the server lives.
func (s *Service) Run(ctx context.Context) {
	for ; ; time.Sleep(15 * time.Second) {
		s.SendPending(ctx)
	}
}

func (s *Service) SendPending(ctx context.Context) {
	notices, err := s.store.TakePending(ctx, batch)
	if err != nil {
		log.Printf("push: %v", err)
		return
	}
	var wait sync.WaitGroup
	slots := make(chan struct{}, parallel)
	for _, notice := range notices {
		wait.Add(1)
		slots <- struct{}{}
		go func() {
			defer func() { <-slots; wait.Done() }()
			s.send(ctx, notice)
		}()
	}
	wait.Wait()
}

func (s *Service) send(ctx context.Context, notice repository.PushNotice) {
	res, err := webpush.SendNotificationWithContext(ctx, message(notice), &webpush.Subscription{
		Endpoint: notice.Endpoint,
		Keys:     webpush.Keys{P256dh: notice.P256dh, Auth: notice.Auth},
	}, &webpush.Options{
		HTTPClient: s.client, Subscriber: s.contact, TTL: keepForSecs,
		VAPIDPublicKey: s.PublicKey, VAPIDPrivateKey: s.privateKey,
	})
	if err != nil {
		log.Printf("push: %v", err)
		return
	}
	defer res.Body.Close()
	switch {
	case res.StatusCode == http.StatusNotFound || res.StatusCode == http.StatusGone:
		// The reader switched notices off in the browser, or the phone is gone.
		if err := s.store.Delete(ctx, notice.Endpoint); err != nil {
			log.Printf("push: %v", err)
		}
	case res.StatusCode >= 300:
		log.Printf("push: %s answered %s", res.Request.URL.Host, res.Status)
	}
}

var whatIsNew = map[string]map[string]string{
	"new_chapter": {"en": "New chapter", "si": "අලුත් පරිච්ඡේදයක්", "ta": "புதிய அத்தியாயம்"},
	"new_story":   {"en": "Just published", "si": "අලුතින් පළ වුණා", "ta": "புதிதாக வெளியானது"},
}

// message is what sw.js shows. Notices with the same tag replace each other, so three
// chapters of one story do not fill the screen.
func message(notice repository.PushNotice) []byte {
	what := whatIsNew[notice.Type][notice.Language]
	if what == "" {
		what = whatIsNew[notice.Type]["en"]
	}
	tag := notice.Link
	if notice.Type == "new_chapter" {
		tag = path.Dir(notice.Link)
	}
	body, _ := json.Marshal(map[string]string{
		"title": notice.Title, "body": what + " · " + notice.Body, "url": notice.Link, "tag": tag,
	})
	return body
}
