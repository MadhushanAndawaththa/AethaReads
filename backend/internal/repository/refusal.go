package repository

import (
	"database/sql"
	"errors"
	"fmt"

	"github.com/lib/pq"
)

// Refusal is why the site turns down what somebody asked for, in words for that person.
// Every other error is a fault of the server and belongs in the log.
type Refusal string

func (r Refusal) Error() string { return string(r) }

func refuse(format string, a ...any) error { return Refusal(fmt.Sprintf(format, a...)) }

// notFound gives a reason when the database clearly said no, or found something that is
// not for this person. When it could not answer at all, that error stays what it is.
func notFound(err error, reason string) error {
	if err == nil || IsNotFound(err) {
		return Refusal(reason)
	}
	return err
}

// IsTaken reports whether the database refused a second one of what may exist only once,
// such as an email address.
func IsTaken(err error) bool {
	var wrong *pq.Error
	return errors.As(err, &wrong) && wrong.Code.Name() == "unique_violation"
}

// IsNotFound reports whether the database looked and found nothing. Text that is not an
// ID at all cannot name anything either.
func IsNotFound(err error) bool {
	var wrong *pq.Error
	return errors.Is(err, sql.ErrNoRows) || errors.As(err, &wrong) && wrong.Code.Name() == "invalid_text_representation"
}
