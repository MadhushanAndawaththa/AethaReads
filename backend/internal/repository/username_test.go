package repository

import (
	"database/sql"
	"errors"
	"regexp"
	"testing"

	"github.com/lib/pq"
)

func TestUsernameFrom(t *testing.T) {
	for name, want := range map[string]string{
		"Nimali Wickramasinghe":             "nimali_wickramasinghe",
		"  A. B. C. ":                       "a_b_c",
		"නිමල් පෙරේරා":                      "nimal_perera",
		"Kasun de Silva of Kandy, the poet": "kasun_de_silva_of_kandy",
		"Jo":                                "reader",
	} {
		if got := usernameFrom(name, 0); got != want {
			t.Errorf("%q: got %q, want %q", name, got, want)
		}
	}
	for try := 1; try < usernameTries; try++ {
		if got := usernameFrom("Nimali", try); !regexp.MustCompile(`^nimali_[1-9][0-9]{0,6}$`).MatchString(got) {
			t.Errorf("try %d gives %q", try, got)
		}
	}
}

func TestOpenAccountTriesAnotherUsername(t *testing.T) {
	taken := &pq.Error{Constraint: "users_username_key"}
	for _, tc := range []struct {
		answers []error
		calls   int
		want    error
	}{
		{[]error{nil}, 1, nil},
		{[]error{sql.ErrNoRows, taken, nil}, 3, nil},
		{[]error{sql.ErrConnDone}, 1, sql.ErrConnDone},
		{[]error{taken, taken, taken, taken, taken, taken}, usernameTries, taken},
	} {
		calls := 0
		err := openAccount("Nimali", func(string) error { calls++; return tc.answers[calls-1] })
		if !errors.Is(err, tc.want) || calls != tc.calls {
			t.Errorf("answers %v: %d calls and %v, want %d and %v", tc.answers, calls, err, tc.calls, tc.want)
		}
	}
}
