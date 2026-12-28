package middleware

import "testing"

func TestCSRFTokenBelongsToOnePerson(t *testing.T) {
	token := GenerateCSRFToken("user-1", "secret")
	if !validateCSRFToken(token, "user-1", "secret") {
		t.Error("a fresh token is refused")
	}
	for name, ok := range map[string]bool{
		"another person":  validateCSRFToken(token, "user-2", "secret"),
		"another secret":  validateCSRFToken(token, "user-1", "other"),
		"a changed token": validateCSRFToken(token[:len(token)-2]+"AA", "user-1", "secret"),
		"no token":        validateCSRFToken("", "user-1", "secret"),
	} {
		if ok {
			t.Errorf("%s is accepted", name)
		}
	}
}
