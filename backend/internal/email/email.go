package email

import (
	"bytes"
	"crypto/rand"
	"crypto/tls"
	"fmt"
	"log"
	"mime"
	"mime/quotedprintable"
	"net"
	"net/mail"
	"net/smtp"
	"strings"
	"time"
)

// Service sends transactional emails via SMTP.
// When Host is empty the email is printed to the log (development mode).
type Service struct {
	host     string
	port     string
	username string
	password string
	from     string
	useTLS   bool
}

func New(host, port, username, password, from string, useTLS bool) *Service {
	return &Service{
		host:     host,
		port:     port,
		username: username,
		password: password,
		from:     from,
		useTLS:   useTLS,
	}
}

// Send delivers a plain-text email. When SMTP is unconfigured it logs instead.
func (s *Service) Send(to, subject, body string) error {
	if s.host == "" {
		log.Printf("[EMAIL no-op] To=%s Subject=%q\n%s", to, subject, body)
		return nil
	}

	from, err := mail.ParseAddress(s.from)
	if err != nil {
		return fmt.Errorf("SMTP_FROM is not a valid address: %w", err)
	}

	return s.deliver(from.Address, to, message(from, to, subject, body))
}

// message writes the mail as mail servers want it. Sinhala and Tamil letters take three
// bytes each, so the text is encoded: lines stay short and survive every mail server.
func message(from *mail.Address, to, subject, body string) []byte {
	var msg bytes.Buffer
	_, domain, _ := strings.Cut(from.Address, "@")
	for _, header := range [][2]string{
		{"From", from.String()},
		{"To", to},
		{"Subject", strings.ReplaceAll(mime.BEncoding.Encode("utf-8", subject), "?= =?", "?=\r\n =?")},
		{"Date", time.Now().Format(time.RFC1123Z)},
		{"Message-ID", "<" + rand.Text() + "@" + domain + ">"},
		{"MIME-Version", "1.0"},
		{"Content-Type", "text/plain; charset=UTF-8"},
		{"Content-Transfer-Encoding", "quoted-printable"},
	} {
		msg.WriteString(header[0] + ": " + header[1] + "\r\n")
	}
	msg.WriteString("\r\n")
	encoder := quotedprintable.NewWriter(&msg)
	encoder.Write([]byte(body)) //nolint:errcheck // a buffer takes everything
	encoder.Close()             //nolint:errcheck
	return msg.Bytes()
}

// deliver hands the message to the mail server, encrypted from the start (port 465) or
// from the moment the server offers it (port 587). A server that does not answer must not
// keep it waiting: many hosting companies block the mail ports without a word.
func (s *Service) deliver(from, to string, msg []byte) error {
	dialer := &net.Dialer{Timeout: 15 * time.Second}
	encryption := &tls.Config{ServerName: s.host, MinVersion: tls.VersionTLS12}
	address := net.JoinHostPort(s.host, s.port)

	var conn net.Conn
	var err error
	if s.useTLS {
		conn, err = tls.DialWithDialer(dialer, "tcp", address, encryption)
	} else {
		conn, err = dialer.Dial("tcp", address)
	}
	if err != nil {
		return fmt.Errorf("the mail server cannot be reached: %w", err)
	}
	defer conn.Close()
	if err := conn.SetDeadline(time.Now().Add(time.Minute)); err != nil {
		return err
	}

	client, err := smtp.NewClient(conn, s.host)
	if err != nil {
		return fmt.Errorf("the mail server does not answer: %w", err)
	}
	if offered, _ := client.Extension("STARTTLS"); offered && !s.useTLS {
		if err := client.StartTLS(encryption); err != nil {
			return fmt.Errorf("the connection to the mail server cannot be encrypted: %w", err)
		}
	}
	if s.username != "" {
		// Go refuses to send the password over a connection that is not encrypted.
		if err := client.Auth(smtp.PlainAuth("", s.username, s.password, s.host)); err != nil {
			return fmt.Errorf("the mail server refused the sign-in: %w", err)
		}
	}
	if err := client.Mail(from); err != nil {
		return fmt.Errorf("the mail server refused the sender: %w", err)
	}
	if err := client.Rcpt(to); err != nil {
		return fmt.Errorf("the mail server refused the recipient: %w", err)
	}
	body, err := client.Data()
	if err != nil {
		return err
	}
	if _, err := body.Write(msg); err != nil {
		return err
	}
	if err := body.Close(); err != nil {
		return fmt.Errorf("the mail server refused the message: %w", err)
	}
	_ = client.Quit() // the message has been accepted
	return nil
}
