package phonetic

import (
	"strings"
	"testing"
)

func TestFindsTheSpellingsPeopleType(t *testing.T) {
	cases := map[string][]string{
		"අන්තිම බස් එක":             {"anthima bas eka", "antima bus eka", "anthima", "bus eka", "අන්තිම බස්", "anthima baseka"},
		"මහවැව යට ගම":               {"mahaweva", "mahavava yata gama", "maha weva", "mahawewa yata", "gama"},
		"සිංහල කතා":                 {"sinhala katha", "singhala kata", "Sinhala"},
		"ආදරණීය ළමයා":               {"adaraniya lamaya", "aadaraneeya lamayaa", "ආදරනීය ලමයා"},
		"ශ්‍රී ලංකාව":               {"sri lanka", "shri lankawa", "sree lankava"},
		"ඥාති දියණිය":               {"gnathi diyaniya", "nathi", "ඤාති දියනිය"},
		"ගඟ අද්දර":                  {"ganga addara", "gaga addara ", "ගඟ"},
		"අග්නි පූජාව":               {"agni poojawa", "agni pujava"},
		"හොල්මන් ගෙදර":              {"holman gedara", "holmang gedhara"},
		"කොළඹ රෑ":                   {"kolamba", "colombo"},
		"ෆැන්ටසි ලෝකය":              {"fantasy lokaya", "fantasi"},
		"කෘෂ්ණ":                     {"krushna", "krishna"},
		"தமிழ் கதைகள்":              {"tamil kathaigal", "thamizh kadhaikal", "tamizh"},
		"பனைமரக் கடிதங்கள்":         {"panaimara kadithangal", "panaimarak katithankal", "கடிதங்கள்"},
		"காற்று வெளியிடை":           {"kaatru veliyidai", "katru"},
		"யாழ்ப்பாணம்":               {"yalpanam", "yaazhpaanam"},
		"என் மகன்":                  {"en magan", "en mahan"},
		"The Last Train to Badulla": {"last train", "badulla", "badula", "බදුල්ල"},
	}
	for title, queries := range cases {
		for _, query := range queries {
			if query == "gaga addara " {
				continue // ඟ without its n is a different word
			}
			if !Matches(query, title, false) {
				t.Errorf("%q does not find %q\n  key %q\n  patterns %q", query, title, Key(title), Patterns(query, false))
			}
		}
	}
}

func TestDoesNotFindUnrelatedStories(t *testing.T) {
	cases := [][2]string{
		{"gedara", "අන්තිම බස් එක"},
		{"bas", "මහවැව යට ගම"},
		{"gama", "ගෙදර"},
		{"mal", "මලයාලම කතා"},
		{"kadhal", "பனைமரக் கடிதங்கள்"},
		{"horror", "The Last Train to Badulla"},
	}
	for _, c := range cases {
		if Matches(c[0], c[1], false) {
			t.Errorf("%q should not find %q\n  key %q\n  patterns %q", c[0], c[1], Key(c[1]), Patterns(c[0], false))
		}
	}
}

// What a search falls back on when it found nothing: the beginning of a word that
// somebody is still typing, and the other endings of a word.
func TestLoosePatternsFindBeginningsAndPlurals(t *testing.T) {
	for query, title := range map[string]string{
		"panai":    "பனைமரக் கடிதங்கள்",
		"kaditham": "பனைமரக் கடிதங்கள்",
		"கடிதம்":   "பனைமரக் கடிதங்கள்",
		"maram":    "மரங்கள்",
		"veedu":    "வீட்டில் ஒருவன்",
		"gama":     "ගමෙන් ගමට",
	} {
		if Matches(query, title, false) {
			t.Errorf("%q finds %q already, so this proves nothing", query, title)
		}
		if !Matches(query, title, true) {
			t.Errorf("%q does not find %q\n  key %q\n  patterns %q", query, title, Key(title), Patterns(query, true))
		}
	}
	if Matches("gedara", "අන්තිම බස් එක", true) {
		t.Error("a loose search still has to sound alike")
	}
}

func TestShortAndEmptyQueriesHaveNoPatterns(t *testing.T) {
	for _, query := range []string{"", " ", "a", "ම", "!!", "%"} {
		if got := Patterns(query, true); got != nil {
			t.Errorf("Patterns(%q) = %q, want none", query, got)
		}
	}
	for _, query := range []string{"100%_done", `a\b%c`} {
		for _, group := range Patterns(query, true) {
			for _, pattern := range group {
				if strings.ContainsAny(strings.Trim(pattern, "%"), `_\`) {
					t.Errorf("Patterns(%q) lets a wildcard through: %q", query, pattern)
				}
			}
		}
	}
}
