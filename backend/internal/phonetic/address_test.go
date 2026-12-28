package phonetic

import (
	"strings"
	"testing"
)

func TestAddress(t *testing.T) {
	for text, want := range map[string]string{
		"අන්තිම බස් එක":             "anthima-bas-eka",
		"නිමල් පෙරේරා":              "nimal-perera",
		"ශ්\u200dරී ලංකාව":          "shri-lankawa",
		"කොළඹ, රෑ":                  "kolamba-ra",
		"කෘෂ්ණ":                     "krushna",
		"ලෝකය":                      "lokaya",
		"ල\u0dd9\u0dcf\u0dcaකය":     "lokaya",
		"தமிழ்க் கவிதை":             "thamizhk-kavithai",
		"யாழினி":                    "yazhini",
		"The Last Train to Badulla": "the-last-train-to-badulla",
		"Café & සඳ 2":               "cafe-and-sanda-2",
		"!!!":                       "",
	} {
		if got := Address(text, 60); got != want {
			t.Errorf("%q: got %q, want %q", text, got, want)
		}
	}
	for text, want := range map[string]string{
		"One two three four five":            "one-two-three-four",
		"One two three fours":                "one-two-three-fours",
		strings.Repeat("සඳ", 30):             "sandasandasandasand",
		"Llanfairpwllgwyngyllgogerychwyrnyn": "llanfairpwllgwyngyl",
	} {
		if got := Address(text, 19); got != want {
			t.Errorf("%q: got %q, want %q", text, got, want)
		}
	}
}
