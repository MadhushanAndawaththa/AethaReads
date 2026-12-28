package handlers

import (
	"fmt"
	"log"
	"net/url"
	"slices"
	"strings"

	"aetha-backend/internal/models"

	"github.com/gofiber/fiber/v2"
)

// The messages the site sends, in the language in which the person uses the site.
// %[1]s is the username, %[2]s the link and %[3]s the name of the site.
type mailText struct{ subject, body string }

func (m mailText) fill(username, link, site string) (subject, body string) {
	return fmt.Sprintf(m.subject, username, link, site), fmt.Sprintf(m.body, username, link, site)
}

var verifyMail = map[string]mailText{
	"en": {"Confirm your email for %[3]s", `Hello %[1]s,

Open this link to confirm your email. It works for 24 hours:

%[2]s

You can read everything without this. You need it to publish, comment, rate and follow.

If you did not make an account on %[3]s, ignore this message.
`},
	"si": {"%[3]s සඳහා ඔබේ විද්‍යුත් තැපෑල තහවුරු කරන්න", `ආයුබෝවන් %[1]s,

ඔබේ විද්‍යුත් තැපෑල තහවුරු කරන්න මේ සබැඳිය විවෘත කරන්න. එය පැය 24ක් වලංගුයි:

%[2]s

කතා කියවන්න මෙය අවශ්‍ය නැහැ. කතා පළ කිරීමට, අදහස් දැක්වීමට, තරු දීමට සහ අනුගමනය කිරීමට මෙය අවශ්‍යයි.

ඔබ %[3]s හි ගිණුමක් සෑදුවේ නැත්නම්, මේ පණිවිඩය නොසලකා හරින්න.
`},
	"ta": {"%[3]s க்கு உங்கள் மின்னஞ்சலை உறுதிப்படுத்துங்கள்", `வணக்கம் %[1]s,

உங்கள் மின்னஞ்சலை உறுதிப்படுத்த இந்த இணைப்பைத் திறங்கள். இது 24 மணி நேரம் செல்லும்:

%[2]s

கதைகளைப் படிக்க இது தேவையில்லை. கதைகளை வெளியிட, கருத்து எழுத, மதிப்பிட, பின்தொடர இது தேவை.

நீங்கள் %[3]s இல் கணக்கு உருவாக்கவில்லை என்றால், இந்தச் செய்தியைப் பொருட்படுத்த வேண்டாம்.
`},
}

var resetMail = map[string]mailText{
	"en": {"Choose a new password for %[3]s", `Hello %[1]s,

Open this link to choose a new password. It works for 15 minutes:

%[2]s

If you did not ask for this, ignore this message. Your password stays the same.
`},
	"si": {"%[3]s සඳහා අලුත් මුරපදයක් තෝරන්න", `ආයුබෝවන් %[1]s,

අලුත් මුරපදයක් තෝරන්න මේ සබැඳිය විවෘත කරන්න. එය මිනිත්තු 15ක් වලංගුයි:

%[2]s

ඔබ මෙය ඉල්ලුවේ නැත්නම්, මේ පණිවිඩය නොසලකා හරින්න. ඔබේ මුරපදය වෙනස් වන්නේ නැහැ.
`},
	"ta": {"%[3]s க்குப் புதிய கடவுச்சொல்லைத் தேர்ந்தெடுங்கள்", `வணக்கம் %[1]s,

புதிய கடவுச்சொல்லைத் தேர்ந்தெடுக்க இந்த இணைப்பைத் திறங்கள். இது 15 நிமிடங்கள் செல்லும்:

%[2]s

நீங்கள் இதைக் கேட்கவில்லை என்றால், இந்தச் செய்தியைப் பொருட்படுத்த வேண்டாம். உங்கள் கடவுச்சொல் மாறாது.
`},
}

// newEmailMail goes to an address that is to replace the one of an account.
var newEmailMail = map[string]mailText{
	"en": {"Confirm your new email for %[3]s", `Hello %[1]s,

Open this link to use this address for your account. It works for 24 hours:

%[2]s

Until then, your old address stays. If you did not ask for this, ignore this message.
`},
	"si": {"%[3]s සඳහා ඔබේ අලුත් විද්‍යුත් තැපෑල තහවුරු කරන්න", `ආයුබෝවන් %[1]s,

ඔබේ ගිණුමට මේ ලිපිනය යොදා ගන්න මේ සබැඳිය විවෘත කරන්න. එය පැය 24ක් වලංගුයි:

%[2]s

එතෙක් ඔබේ පරණ ලිපිනය වෙනස් වන්නේ නැහැ. ඔබ මෙය ඉල්ලුවේ නැත්නම්, මේ පණිවිඩය නොසලකා හරින්න.
`},
	"ta": {"%[3]s க்கு உங்கள் புதிய மின்னஞ்சலை உறுதிப்படுத்துங்கள்", `வணக்கம் %[1]s,

உங்கள் கணக்கிற்கு இந்த முகவரியைப் பயன்படுத்த இந்த இணைப்பைத் திறங்கள். இது 24 மணி நேரம் செல்லும்:

%[2]s

அதுவரை உங்கள் பழைய முகவரி மாறாது. நீங்கள் இதைக் கேட்கவில்லை என்றால், இந்தச் செய்தியைப் பொருட்படுத்த வேண்டாம்.
`},
}

// oldEmailMail tells the owner of the present address, who may not be the one who asked. It
// leaves out the new address: people also change it to get away from a mailbox that somebody
// else reads.
var oldEmailMail = map[string]mailText{
	"en": {"%[3]s: a new email address for your account", `Hello %[1]s,

Somebody who is signed in to your account asked to change its email address.

If this was not you, choose a new password now. That also stops the change:

%[2]s

If it was you, there is nothing to do.
`},
	"si": {"%[3]s: ඔබේ ගිණුමට අලුත් විද්‍යුත් තැපෑලක්", `ආයුබෝවන් %[1]s,

ඔබේ ගිණුමට ඇතුළු වී සිටින කෙනෙක් එහි විද්‍යුත් තැපැල් ලිපිනය වෙනස් කරන්න ඉල්ලුවා.

ඒ ඔබ නොවේ නම්, දැන්ම අලුත් මුරපදයක් තෝරන්න. එවිට මේ වෙනස් කිරීමත් නවතිනවා:

%[2]s

ඒ ඔබ නම්, කිසිවක් කරන්න අවශ්‍ය නැහැ.
`},
	"ta": {"%[3]s: உங்கள் கணக்கிற்குப் புதிய மின்னஞ்சல்", `வணக்கம் %[1]s,

உங்கள் கணக்கில் உள்நுழைந்துள்ள ஒருவர் அதன் மின்னஞ்சல் முகவரியை மாற்றக் கேட்டுள்ளார்.

அது நீங்கள் இல்லை என்றால், இப்போதே புதிய கடவுச்சொல்லைத் தேர்ந்தெடுங்கள். அது இந்த மாற்றத்தையும் நிறுத்தும்:

%[2]s

அது நீங்கள்தான் என்றால், எதுவும் செய்ய வேண்டாம்.
`},
}

// readerLanguage gives the language of the site for this person: the one they chose on this
// device, otherwise that of their account ("" if unknown), otherwise that of the browser.
// The frontend decides in the same way (i18n-server.ts).
func readerLanguage(c *fiber.Ctx, account string) string {
	browser := c.Get("Accept-Language")
	if len(browser) > 2 {
		browser = browser[:2]
	}
	for _, wanted := range []string{c.Cookies(siteCookie), account, strings.ToLower(browser)} {
		if i := slices.Index(languages, wanted); i >= 0 {
			return languages[i]
		}
	}
	return "en"
}

func (h *AuthHandler) sendVerificationEmail(to, username, language, token string) {
	h.sendLink(verifyMail[language], to, username, "/auth/verify-email", token)
}

func (h *AuthHandler) sendPasswordResetEmail(to, username, language, token string) {
	h.sendLink(resetMail[language], to, username, "/auth/reset-password", token)
}

// sendEmailChange asks the new mailbox for its consent and tells the old one.
func (h *AuthHandler) sendEmailChange(user *models.User, to, language, token string) {
	h.sendLink(newEmailMail[language], to, user.Username, "/auth/verify-email", token)
	h.sendLink(oldEmailMail[language], user.Email, user.Username, "/auth/forgot-password", "")
}

func (h *AuthHandler) sendLink(text mailText, to, username, page, token string) {
	link := h.cfg.FrontendURL + page
	if token != "" {
		link += "?token=" + url.QueryEscape(token)
	}
	subject, body := text.fill(username, link, h.cfg.SiteName)
	if err := h.emailSvc.Send(to, subject, body); err != nil {
		log.Printf("failed to send the email with a link to %s: %v", page, err)
	}
}
