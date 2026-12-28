package handlers

import (
	"bytes"
	"image"
	"image/png"
	"strings"
	"testing"

	"aetha-backend/internal/models"
)

func picture(t *testing.T, width, height int) *bytes.Reader {
	t.Helper()
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, width, height))); err != nil {
		t.Fatal(err)
	}
	return bytes.NewReader(buf.Bytes())
}

func TestProcessPictureCropsToShape(t *testing.T) {
	for _, want := range [][2]int{{coverWidth, coverHeight}, {avatarSize, avatarSize}} {
		got, err := processPicture(picture(t, 1000, 500), want[0], want[1])
		if err != nil {
			t.Fatal(err)
		}
		if b := got.Bounds(); b.Dx() != want[0] || b.Dy() != want[1] {
			t.Errorf("picture is %v, want %v", b, want)
		}
	}
	if _, err := processPicture(picture(t, 60, 60), avatarSize, avatarSize); err == nil {
		t.Error("a picture of 60 pixels was accepted")
	}
}

func TestProcessPictureRejectsNonImages(t *testing.T) {
	for _, in := range []string{"", "<svg onload=alert(1)>", "%PDF-1.7"} {
		if _, err := processPicture(strings.NewReader(in), coverWidth, coverHeight); err == nil {
			t.Errorf("processPicture(%q) accepted a non-image", in)
		}
	}
}

func TestSupportLinksLeadToPaymentPagesOnly(t *testing.T) {
	good := []string{"", "https://ko-fi.com/writer", "https://www.paypal.com/paypalme/writer", " https://PayPal.me/writer ", "https://www.payhere.lk/pay/abc"}
	bad := []string{"http://ko-fi.com/writer", "https://ko-fi.com.evil.lk/x", "https://evilko-fi.com/x", "https://ko-fi.com@evil.lk/x",
		"https://ko-fi.com:8443/x", "javascript:alert(1)", "ko-fi.com/writer", "https://example.lk"}
	for _, link := range good {
		if !validSupportURL(link) {
			t.Errorf("%q was refused", link)
		}
	}
	for _, link := range bad {
		if validSupportURL(link) {
			t.Errorf("%q was accepted", link)
		}
	}
}

func TestValidateCorrection(t *testing.T) {
	cases := []struct {
		name string
		req  models.CorrectionRequest
		ok   bool
	}{
		{"one word", models.CorrectionRequest{Original: "ගෙදට", Suggestion: "ගෙදර"}, true},
		{"a doubled word removed", models.CorrectionRequest{Original: " the", Suggestion: ""}, true},
		{"nothing selected", models.CorrectionRequest{Original: "  ", Suggestion: "x"}, false},
		{"nothing changed", models.CorrectionRequest{Original: "same", Suggestion: "same"}, false},
		{"a letter to the writer", models.CorrectionRequest{Original: "a", Suggestion: strings.Repeat("b", 80)}, false},
		{"a whole page", models.CorrectionRequest{Original: strings.Repeat("ක", 301), Suggestion: "x"}, false},
		{"more than one line", models.CorrectionRequest{Original: "one two", Suggestion: "one\ntwo"}, false},
	}
	for _, tc := range cases {
		if problem := validateCorrection(&tc.req); (problem == "") != tc.ok {
			t.Errorf("%s: %q", tc.name, problem)
		}
	}
}

func TestNotesToReadersAreShort(t *testing.T) {
	text := strings.Repeat("word ", 20)
	if err := validateChapterSubmission("One", text, strings.Repeat("ක", maxNoteRunes), "published", nil); err != nil {
		t.Error(err)
	}
	if err := validateChapterSubmission("One", text, strings.Repeat("ක", maxNoteRunes+1), "draft", nil); err == nil {
		t.Error("an endless note was accepted")
	}
}

func TestValidateProfileRejectsScriptLinks(t *testing.T) {
	bad := "javascript:alert(1)"
	good := "https://example.lk/me"
	badSocial, goodSocial := `{"facebook":"javascript:alert(1)"}`, `{"facebook":"https://facebook.com/x","discord":""}`
	cases := []struct {
		name string
		req  models.UpdateUserProfileRequest
		ok   bool
	}{
		{"website script", models.UpdateUserProfileRequest{WebsiteURL: &bad}, false},
		{"support script", models.UpdateUserProfileRequest{SupportURL: &bad}, false},
		{"social script", models.UpdateUserProfileRequest{SocialLinks: &badSocial}, false},
		{"valid", models.UpdateUserProfileRequest{WebsiteURL: &good, SocialLinks: &goodSocial}, true},
	}
	for _, tc := range cases {
		if err := validateProfile(&tc.req); (err == nil) != tc.ok {
			t.Errorf("%s: err = %v", tc.name, err)
		}
	}
}

// The address is what people sign in with, so two spellings of one must not be two accounts.
func TestReadEmail(t *testing.T) {
	for typed, want := range map[string]string{
		" Nimali.Perera@Example.LK ":             "nimali.perera@example.lk",
		"a+b@example.com":                        "a+b@example.com",
		"nimali@gmail.con":                       "nimali@gmail.con", // only its owner can tell
		"nimali":                                 "",
		"nimali@":                                "",
		"":                                       "",
		"Nimali <n@example.lk>":                  "",
		"a@example.lk, b@example.lk":             "",
		strings.Repeat("a", 250) + "@example.lk": "",
	} {
		if got := readEmail(typed); got != want {
			t.Errorf("readEmail(%q) = %q, want %q", typed, got, want)
		}
	}
}

func TestReadName(t *testing.T) {
	for typed, want := range map[string]string{
		"  නිමල්   පෙරේරා ":     "නිමල් පෙරේරා",
		"ශ්\u200dරීනි":          "ශ්\u200dරීනි",
		"கவிதா":                 "கவிதா",
		"Two\nlines":            "Two lines",
		"":                      "",
		"\u200b \u200d":         "",
		"...":                   "",
		strings.Repeat("a", 60): strings.Repeat("a", 60),
		strings.Repeat("a", 61): "",
	} {
		if got := readName(typed); got != want {
			t.Errorf("%q: got %q, want %q", typed, got, want)
		}
	}
}
