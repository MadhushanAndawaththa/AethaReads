package repository

import "testing"

func TestComputeStreak(t *testing.T) {
	cases := []struct {
		name                    string
		daysAgo                 []int
		current, longest, total int
		today                   bool
	}{
		{"never read", nil, 0, 0, 0, false},
		{"read today only", []int{0}, 1, 1, 1, true},
		{"yesterday still counts", []int{1, 2, 3}, 3, 3, 3, false},
		{"broken streak", []int{2, 3}, 0, 2, 2, false},
		{"longer streak in the past", []int{0, 1, 5, 6, 7, 8}, 2, 4, 6, true},
	}
	for _, tc := range cases {
		got := computeStreak(tc.daysAgo)
		if got.Current != tc.current || got.Longest != tc.longest || got.TotalDays != tc.total || got.ReadToday != tc.today {
			t.Errorf("%s: got %+v", tc.name, got)
		}
	}
}

func TestNormalizeTags(t *testing.T) {
	got := normalizeTags([]string{" #Campus  Life ", "campus life", "", "ආදරය"})
	if len(got) != 2 || got[0] != "campus life" || got[1] != "ආදරය" {
		t.Fatalf("normalizeTags = %v", got)
	}
}
