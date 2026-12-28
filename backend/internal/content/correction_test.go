package content

import "testing"

func TestCorrectionApply(t *testing.T) {
	cases := []struct {
		name, source string
		c            Correction
		want         string // "" means it must refuse
	}{
		{"simple", "මම ගෙදර යනව.", Correction{Original: "යනව", Suggestion: "යනවා"}, "මම ගෙදර යනවා."},
		{"formatting stays", "He **recieved** the *letter*.", Correction{Original: "recieved the letter", Suggestion: "received the letter"}, "He **received** the *letter*."},
		{"second of two", "teh cat saw teh dog", Correction{Original: "teh", Suggestion: "the", Before: "teh cat saw ", After: " dog"}, "teh cat saw the dog"},
		{"first of two", "teh cat saw teh dog", Correction{Original: "teh", Suggestion: "the", After: " cat saw teh dog"}, "the cat saw teh dog"},
		{"cannot tell which", "ha ha", Correction{Original: "ha", Suggestion: "Ha"}, ""},
		{"already changed", "the cat", Correction{Original: "teh", Suggestion: "the"}, ""},
		{"marker inside the change", "a b**ro**ken word", Correction{Original: "broken", Suggestion: "spoken"}, ""},
		{"remove a word", "the the end", Correction{Original: "the the end", Suggestion: "the end"}, "the end"},
		{"add at the end", "The end", Correction{Original: "end", Suggestion: "end."}, "The end."},
		{"add inside", "அவன் வந்தன்", Correction{Original: "வந்தன்", Suggestion: "வந்தான்"}, "அவன் வந்தான்"},
		{"add after bold", "a **bold** word", Correction{Original: "bold", Suggestion: "bolder"}, "a **bolder** word"},
		{"snake_case is not a marker", "use snake_case her", Correction{Original: "snake_case her", Suggestion: "snake_case here"}, "use snake_case here"},
		{"empty", "text", Correction{Original: "", Suggestion: "x"}, ""},
	}
	for _, tc := range cases {
		got, ok := tc.c.Apply(tc.source)
		if tc.want == "" {
			if ok || got != tc.source {
				t.Errorf("%s: should refuse, got %q", tc.name, got)
			}
			continue
		}
		if !ok || got != tc.want {
			t.Errorf("%s: got %q (%v), want %q", tc.name, got, ok, tc.want)
		}
	}
}
