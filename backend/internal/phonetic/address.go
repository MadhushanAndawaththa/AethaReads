package phonetic

import (
	"strings"

	"github.com/gosimple/slug"
)

// Address makes the readable part of a link out of a title or a name: අන්තිම බස් එක becomes
// anthima-bas-eka. People see it when a link is sent to them, and trust it more when they
// can read it. It has at most so many letters, and none if there is nothing to spell.
func Address(text string, longest int) string {
	address := slug.Make(spell(text))
	if len(address) > longest {
		whole := strings.LastIndexByte(address[:longest+1], '-')
		if whole < 1 {
			whole = longest
		}
		address = address[:whole]
	}
	return strings.Trim(address, "-_")
}

// spell writes Sinhala and Tamil words with English letters, the way people here write their
// names. The search does without it: it has to forgive every other spelling too.
func spell(text string) string {
	var out strings.Builder
	runes := []rune(oneSign.Replace(text))
	for i, r := range runes {
		consonant := spelledConsonants[r]
		sign, isSign := spelledSigns[r]
		switch {
		case consonant != "":
			out.WriteString(consonant)
			// It is followed by an "a", unless a sign says something else.
			if i+1 == len(runes) || !hasKey(spelledSigns, runes[i+1]) {
				out.WriteByte('a')
			}
		case isSign:
			out.WriteString(sign)
		case spelledVowels[r] != "":
			out.WriteString(spelledVowels[r])
		case r != '\u200d' && r != '\u200c':
			out.WriteRune(r)
		}
	}
	return out.String()
}

func hasKey(signs map[rune]string, r rune) bool {
	_, ok := signs[r]
	return ok
}

// oneSign joins vowel signs that some keyboards write in two or three parts.
var oneSign = strings.NewReplacer(
	"\u0dd9\u0dcf\u0dca", "\u0ddd", "\u0dd9\u0dcf", "\u0ddc", "\u0ddc\u0dca", "\u0ddd", "\u0dd9\u0dca", "\u0dda", "\u0dd9\u0ddf", "\u0dde",
	"\u0bc6\u0bbe", "\u0bca", "\u0bc7\u0bbe", "\u0bcb", "\u0bc6\u0bd7", "\u0bcc",
)

var spelledConsonants = map[rune]string{
	'ක': "k", 'ඛ': "kh", 'ග': "g", 'ඝ': "gh", 'ඞ': "ng", 'ඟ': "ng", 'ච': "ch", 'ඡ': "ch", 'ජ': "j", 'ඣ': "jh",
	'ඤ': "n", 'ඥ': "gn", 'ඦ': "nj", 'ට': "t", 'ඨ': "t", 'ඩ': "d", 'ඪ': "d", 'ණ': "n", 'ඬ': "nd", 'ත': "th",
	'ථ': "th", 'ද': "d", 'ධ': "dh", 'න': "n", 'ඳ': "nd", 'ප': "p", 'ඵ': "ph", 'බ': "b", 'භ': "bh", 'ම': "m",
	'ඹ': "mb", 'ය': "y", 'ර': "r", 'ල': "l", 'ව': "w", 'ශ': "sh", 'ෂ': "sh", 'ස': "s", 'හ': "h", 'ළ': "l", 'ෆ': "f",

	'க': "k", 'ங': "ng", 'ச': "s", 'ஞ': "n", 'ட': "t", 'ண': "n", 'த': "th", 'ந': "n", 'ப': "p", 'ம': "m",
	'ய': "y", 'ர': "r", 'ல': "l", 'வ': "v", 'ழ': "zh", 'ள': "l", 'ற': "r", 'ன': "n", 'ஜ': "j", 'ஶ': "sh",
	'ஷ': "sh", 'ஸ': "s", 'ஹ': "h",
}

var spelledVowels = map[rune]string{
	'අ': "a", 'ආ': "a", 'ඇ': "a", 'ඈ': "a", 'ඉ': "i", 'ඊ': "i", 'උ': "u", 'ඌ': "u", 'ඍ': "ru", 'ඎ': "ru",
	'එ': "e", 'ඒ': "e", 'ඓ': "ai", 'ඔ': "o", 'ඕ': "o", 'ඖ': "au", 'ං': "n", 'ඃ': "h",

	'அ': "a", 'ஆ': "a", 'இ': "i", 'ஈ': "i", 'உ': "u", 'ஊ': "u", 'எ': "e", 'ஏ': "e", 'ஐ': "ai", 'ஒ': "o",
	'ஓ': "o", 'ஔ': "au",
}

// What follows a consonant in place of its "a".
var spelledSigns = map[rune]string{
	'්': "", 'ා': "a", 'ැ': "a", 'ෑ': "a", 'ි': "i", 'ී': "i", 'ු': "u", 'ූ': "u", 'ෘ': "ru", 'ෲ': "ru",
	'ෙ': "e", 'ේ': "e", 'ෛ': "ai", 'ො': "o", 'ෝ': "o", 'ෞ': "au",

	'்': "", 'ா': "a", 'ி': "i", 'ீ': "i", 'ு': "u", 'ூ': "u", 'ெ': "e", 'ே': "e", 'ை': "ai",
	'ொ': "o", 'ோ': "o", 'ௌ': "au",
}
