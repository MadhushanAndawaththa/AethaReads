package middleware

import (
	"context"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
)

// Wrong passwords count per account and address together. Counted per address alone, a few
// forgotten passwords would lock out a whole school; counted per account alone, anybody
// could lock out anybody. How often one address may try at all is limited in the router.
const (
	maxLoginFailures = 5
	loginLockout     = 15 * time.Minute
)

func loginFailuresKey(email, ip string) string {
	return fmt.Sprintf("bf:email:%s:ip:%s", email, ip)
}

// CheckLoginAllowed returns false after too many wrong passwords. Without Redis it lets
// people in, so that they can still use the site.
func CheckLoginAllowed(ctx context.Context, rdb *redis.Client, email, ip string) bool {
	failures, err := rdb.Get(ctx, loginFailuresKey(email, ip)).Int()
	return err != nil || failures < maxLoginFailures
}

func RecordFailedLogin(ctx context.Context, rdb *redis.Client, email, ip string) {
	pipe := rdb.Pipeline()
	pipe.Incr(ctx, loginFailuresKey(email, ip))
	pipe.Expire(ctx, loginFailuresKey(email, ip), loginLockout)
	pipe.Exec(ctx) //nolint:errcheck
}

func ClearLoginAttempts(ctx context.Context, rdb *redis.Client, email, ip string) {
	rdb.Del(ctx, loginFailuresKey(email, ip)) //nolint:errcheck
}
