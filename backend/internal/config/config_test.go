package config

import "testing"

func TestValidateRefusesUnsafeProduction(t *testing.T) {
	cfg := Load()
	cfg.Env = "production"
	if cfg.Validate() == nil {
		t.Fatal("development defaults were accepted in production")
	}

	cfg.Auth.JWTSecret = "0123456789abcdef0123456789abcdef"
	cfg.DB.Password = "a-real-password"
	cfg.Auth.FrontendURL = "https://example.lk"
	cfg.Auth.CookieSecure = true
	cfg.Auth.RequireEmailVerification = false
	cfg.SeedDemo = false
	if err := cfg.Validate(); err != nil {
		t.Fatalf("safe production configuration rejected: %v", err)
	}

	cfg.Email.Host = "smtp.example.com"
	for from, fine := range map[string]bool{"": false, "Aetha": false, "hello@example.lk": true, "Aetha <hello@example.lk>": true} {
		cfg.Email.From = from
		if err := cfg.Validate(); (err == nil) != fine {
			t.Errorf("sender %q: %v", from, err)
		}
	}
}
