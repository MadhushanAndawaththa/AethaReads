package push

import (
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"aetha-backend/internal/repository"
)

type fakeStore struct {
	mu       sync.Mutex
	settings map[string]string
	pending  []repository.PushNotice
	deleted  []string
}

func (f *fakeStore) Setting(_ context.Context, key, value string) (string, error) {
	if f.settings[key] == "" && value != "" {
		f.settings[key] = value
	}
	return f.settings[key], nil
}

func (f *fakeStore) TakePending(context.Context, int) ([]repository.PushNotice, error) {
	pending := f.pending
	f.pending = nil
	return pending, nil
}

func (f *fakeStore) Delete(_ context.Context, endpoint string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.deleted = append(f.deleted, endpoint)
	return nil
}

func browserKeys(t *testing.T) (p256dh, auth string) {
	t.Helper()
	key, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return base64.RawURLEncoding.EncodeToString(key.PublicKey().Bytes()), base64.RawURLEncoding.EncodeToString(make([]byte, 16))
}

func TestSendPendingEncryptsAndForgetsDeadDevices(t *testing.T) {
	var mu sync.Mutex
	got := map[string]*http.Request{}
	bodies := map[string]string{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		mu.Lock()
		got[r.URL.Path], bodies[r.URL.Path] = r, string(body)
		mu.Unlock()
		if r.URL.Path == "/gone" {
			w.WriteHeader(http.StatusGone)
			return
		}
		w.WriteHeader(http.StatusCreated)
	}))
	defer server.Close()

	store := &fakeStore{settings: map[string]string{}}
	service, err := New(context.Background(), store, "https://aetha.example")
	if err != nil {
		t.Fatal(err)
	}
	p256dh, auth := browserKeys(t)
	if !ValidKeys(p256dh, auth) {
		t.Fatal("real browser keys were refused")
	}
	for _, name := range []string{"/alive", "/gone"} {
		store.pending = append(store.pending, repository.PushNotice{
			PushDevice: repository.PushDevice{Endpoint: server.URL + name, P256dh: p256dh, Auth: auth, Language: "si"},
			Type:       "new_chapter", Title: "Secret title", Body: "#2 Two", Link: "/novel/x/2",
		})
	}
	service.SendPending(context.Background())

	request := got["/alive"]
	if request == nil || !strings.HasPrefix(request.Header.Get("Authorization"), "vapid t=") || request.Header.Get("Content-Encoding") != "aes128gcm" {
		t.Fatalf("notice was not sent as web push: %+v", request)
	}
	if strings.Contains(bodies["/alive"], "Secret title") {
		t.Error("the push service can read the notice")
	}
	if len(store.deleted) != 1 || store.deleted[0] != server.URL+"/gone" {
		t.Errorf("deleted %q, want only the dead device", store.deleted)
	}

	again, err := New(context.Background(), store, "https://aetha.example")
	if err != nil || again.PublicKey != service.PublicKey {
		t.Error("the signing key changed on restart, which would silence every phone")
	}
}

func TestMessageLanguageAndTag(t *testing.T) {
	var m map[string]string
	_ = json.Unmarshal(message(repository.PushNotice{
		PushDevice: repository.PushDevice{Language: "ta"}, Type: "new_chapter", Title: "T", Body: "#3 C", Link: "/novel/s/3"}), &m)
	if m["body"] != "புதிய அத்தியாயம் · #3 C" || m["tag"] != "/novel/s" || m["url"] != "/novel/s/3" {
		t.Errorf("message = %v", m)
	}
	_ = json.Unmarshal(message(repository.PushNotice{Type: "new_story", Title: "W", Body: "S", Link: "/novel/s"}), &m)
	if m["body"] != "Just published · S" || m["tag"] != "/novel/s" {
		t.Errorf("message = %v", m)
	}
}

func TestAllowedEndpoint(t *testing.T) {
	for endpoint, want := range map[string]bool{
		"https://fcm.googleapis.com/fcm/send/abc":                 true,
		"https://updates.push.services.mozilla.com/wpush/v2/abc":  true,
		"https://web.push.apple.com/abc":                          true,
		"https://wns2-pn1p.notify.windows.com/w/?token=abc":       true,
		"http://fcm.googleapis.com/fcm/send/abc":                  false,
		"https://fcm.googleapis.com:8080/x":                       false,
		"https://fcm.googleapis.com@evil.example/x":               false,
		"https://fcm.googleapis.com.evil.example/x":               false,
		"https://postgres:5432/":                                  false,
		"https://127.0.0.1/":                                      false,
		"https://evilnotify.windows.com/":                         false,
		"":                                                        false,
		"https://fcm.googleapis.com/" + strings.Repeat("a", 1000): false,
	} {
		if got := AllowedEndpoint(endpoint); got != want {
			t.Errorf("AllowedEndpoint(%.60q) = %v, want %v", endpoint, got, want)
		}
	}
	if ValidKeys("short", "x") || ValidKeys("", "") {
		t.Error("broken keys accepted")
	}
}
