package email

import (
	"bytes"
	"io"
	"mime"
	"mime/quotedprintable"
	"net/mail"
	"strings"
	"testing"
)

func TestMessageKeepsSinhalaAndTheLink(t *testing.T) {
	const subject = "Aetha සඳහා ඔබේ විද්‍යුත් තැපෑල තහවුරු කරන්න"
	link := "https://aetha.lk/auth/verify-email?token=" + strings.Repeat("ab12", 16)
	body := "ආයුබෝවන්,\n\n" + strings.Repeat("ඔබේ විද්‍යුත් තැපෑල තහවුරු කරන්න. ", 8) + "\n\n" + link + "\n"

	raw := message(&mail.Address{Name: "Aetha", Address: "hello@aetha.lk"}, "reader@example.com", subject, body)
	for _, line := range bytes.Split(raw, []byte("\r\n")) {
		if len(line) > 100 {
			t.Fatalf("a line of %d bytes is too long for some mail servers", len(line))
		}
	}

	msg, err := mail.ReadMessage(bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	if got, err := new(mime.WordDecoder).DecodeHeader(msg.Header.Get("Subject")); err != nil || got != subject {
		t.Fatalf("subject = %q, %v", got, err)
	}
	if _, err := msg.Header.Date(); err != nil {
		t.Fatalf("date: %v", err)
	}
	if id := msg.Header.Get("Message-ID"); !strings.HasSuffix(id, "@aetha.lk>") {
		t.Fatalf("message id = %q", id)
	}
	got, err := io.ReadAll(quotedprintable.NewReader(msg.Body))
	if err != nil || strings.ReplaceAll(string(got), "\r\n", "\n") != body {
		t.Fatalf("body = %q, %v", got, err)
	}
}
