// Package phonetic turns words into a rough "how it sounds" key, so that a story
// called අන්තිම බස් එක is found by typing "anthima bas eka" on an English keyboard.
//
// Nobody agrees on how to spell Sinhala or Tamil in English letters, so the key
// keeps only what the spellings share: the consonants, without aspirates, doubled
// letters or vowels. Tamil letters do not say whether a sound is voiced (க is both
// k and g), so Tamil words use a smaller alphabet where those are the same.
package phonetic

import (
	"slices"
	"strings"
	"unicode"
)

// Words in a key are written as mark + skeleton + ";". The joined forms hold a
// whole text without its spaces: writers and readers split words differently.
const (
	voiced       = " " // Sinhala and Latin words
	plain        = "~" // Tamil words
	voicedJoined = "="
	plainJoined  = "#"

	vowel = 'a' // stands for any vowel between consonants
)

// Shorter pieces match far too much when they may start anywhere.
const (
	minPrefix = 3
	minJoined = 4
	minQuery  = 2
)

// Key returns the text to store next to a story. Each argument, such as the title
// or one tag, is a separate phrase.
func Key(phrases ...string) string {
	var key strings.Builder
	for _, phrase := range phrases {
		var joined, joinedPlain strings.Builder
		for _, word := range split(phrase) {
			tokens, tamil := tokenize(word)
			skeleton := fold(tokens, tamil)
			if skeleton == "" {
				continue
			}
			if tamil {
				key.WriteString(plain + skeleton + ";")
				joinedPlain.WriteString(strings.TrimPrefix(skeleton, "A"))
			} else {
				key.WriteString(voiced + skeleton + ";")
				joined.WriteString(strings.TrimPrefix(skeleton, "A"))
			}
		}
		if joined.Len() >= minJoined {
			key.WriteString(voicedJoined + joined.String() + ";")
		}
		if joinedPlain.Len() >= minJoined {
			key.WriteString(plainJoined + joinedPlain.String() + ";")
		}
	}
	return key.String()
}

// Patterns returns groups of LIKE patterns. A story matches when its key matches
// every pattern of at least one group. There are none for queries that are too short.
//
// A piece with few consonants, such as "gama", must be a whole word, because it would
// begin far too many. When that finds nothing, loose patterns let it: "panai" then
// finds பனைமரம், and கடிதம் finds its plural கடிதங்கள்.
func Patterns(query string, loose bool) [][]string {
	var asSinhala, asTamil []string
	var joined, joinedPlain strings.Builder
	total := 0
	for _, word := range split(query) {
		tokens, tamil := tokenize(word)
		skeleton, skeletonPlain := fold(tokens, false), fold(tokens, true)
		if skeletonPlain == "" {
			continue
		}
		total += len(skeletonPlain)
		joinedPlain.WriteString(strings.TrimPrefix(skeletonPlain, "A"))
		switch {
		case tamil:
			asSinhala = append(asSinhala, wordPattern(plain, skeletonPlain, loose))
			asTamil = append(asTamil, wordPattern(plain, skeletonPlain, loose))
		case isLatin(word):
			joined.WriteString(strings.TrimPrefix(skeleton, "A"))
			asSinhala = append(asSinhala, wordPattern(voiced, skeleton, loose))
			asTamil = append(asTamil, wordPattern(plain, skeletonPlain, loose))
		default:
			joined.WriteString(strings.TrimPrefix(skeleton, "A"))
			asSinhala = append(asSinhala, wordPattern(voiced, skeleton, loose))
			asTamil = append(asTamil, wordPattern(voiced, skeleton, loose))
		}
	}
	if total < minQuery {
		return nil
	}
	groups := [][]string{asSinhala, asTamil}
	if joined.Len() >= minJoined {
		groups = append(groups, []string{"%" + voicedJoined + "%" + joined.String() + "%"})
	}
	if joinedPlain.Len() >= minJoined {
		groups = append(groups, []string{"%" + plainJoined + "%" + joinedPlain.String() + "%"})
	}
	return groups
}

// Matches reports whether a query finds a text by its sound. It does here what the database
// does with Patterns and a stored key.
func Matches(query, text string, loose bool) bool {
	key := Key(text)
	for _, group := range Patterns(query, loose) {
		if !slices.ContainsFunc(group, func(pattern string) bool { return !like(key, pattern) }) {
			return true
		}
	}
	return false
}

// like is LIKE in SQL with % only, which is all that Patterns uses.
func like(text, pattern string) bool {
	parts := strings.Split(pattern, "%")
	rest, ok := strings.CutPrefix(text, parts[0])
	for _, part := range parts[1:] {
		if ok {
			_, rest, ok = strings.Cut(rest, part)
		}
	}
	return ok
}

func wordPattern(mark, skeleton string, loose bool) string {
	if loose && mark == plain && len(skeleton) >= minPrefix {
		skeleton = strings.TrimSuffix(skeleton, "m")
	}
	if !loose && len(skeleton) < minPrefix {
		return "%" + mark + skeleton + ";%"
	}
	return "%" + mark + skeleton + "%"
}

func split(text string) []string {
	return strings.FieldsFunc(strings.ToLower(text), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r) && !unicode.IsMark(r) && r != '\u200d' && r != '\u200c'
	})
}

func isLatin(word string) bool {
	for _, r := range word {
		if unicode.In(r, unicode.Sinhala, unicode.Tamil) {
			return false
		}
	}
	return true
}

// fold drops vowels (a leading one becomes "A"), doubled consonants, and the g of
// "ng", which people write or leave out as they like (Sinhala, Singhala).
func fold(tokens []rune, merge bool) string {
	var out strings.Builder
	var last rune // the previous token, including vowels
	for i, t := range tokens {
		if merge {
			if m, ok := voicelessOf[t]; ok {
				t = m
			}
		}
		switch {
		case t == vowel:
			if i == 0 {
				out.WriteByte('A')
			}
		case t == last:
			continue
		case last == 'n' && (t == 'g' || merge && t == 'k'):
			continue // keep last = 'n'
		case t == 'g' && i+1 < len(tokens) && tokens[i+1] == 'n':
			continue // gnathi is written nathi as often
		default:
			out.WriteRune(t)
		}
		last = t
	}
	return out.String()
}

var voicelessOf = map[rune]rune{'g': 'k', 'h': 'k', 'd': 't', 'b': 'p', 'f': 'p', 'j': 's', 'c': 's'}

// tokenize spells one word as consonants and vowels, and says if it is Tamil.
func tokenize(word string) (tokens []rune, tamil bool) {
	runes := []rune(word)
	for _, r := range runes {
		if unicode.Is(unicode.Tamil, r) {
			return indic(runes, tamilLetters), true
		}
		if unicode.Is(unicode.Sinhala, r) {
			return indic(runes, sinhalaLetters), false
		}
	}
	return latin(runes), false
}

var sinhalaLetters = map[rune]string{
	'ක': "k", 'ඛ': "k", 'ග': "g", 'ඝ': "g", 'ඞ': "n", 'ඟ': "ng", 'ච': "c", 'ඡ': "c", 'ජ': "j", 'ඣ': "j",
	'ඤ': "n", 'ඥ': "n", 'ඦ': "nj", 'ට': "t", 'ඨ': "t", 'ඩ': "d", 'ඪ': "d", 'ණ': "n", 'ඬ': "nd", 'ත': "t",
	'ථ': "t", 'ද': "d", 'ධ': "d", 'න': "n", 'ඳ': "nd", 'ප': "p", 'ඵ': "p", 'බ': "b", 'භ': "b", 'ම': "m",
	'ඹ': "mb", 'ය': "y", 'ර': "r", 'ල': "l", 'ව': "v", 'ශ': "s", 'ෂ': "s", 'ස': "s", 'හ': "h", 'ළ': "l", 'ෆ': "f",
}

var tamilLetters = map[rune]string{
	'க': "k", 'ங': "n", 'ச': "s", 'ஞ': "n", 'ட': "t", 'ண': "n", 'த': "t", 'ந': "n", 'ப': "p", 'ம': "m",
	'ய': "y", 'ர': "r", 'ல': "l", 'வ': "v", 'ழ': "l", 'ள': "l", 'ற': "r", 'ன': "n", 'ஜ': "s", 'ஶ': "s",
	'ஷ': "s", 'ஸ': "s", 'ஹ': "k",
}

// indic reads a script in which every consonant carries a vowel unless a sign
// (්  or ்) takes it away.
func indic(runes []rune, letters map[rune]string) []rune {
	var out []rune
	add := func(s string) { out = append(out, []rune(s)...) }
	for i, r := range runes {
		next := func(n int) rune {
			if i+n < len(runes) {
				return runes[i+n]
			}
			return 0
		}
		switch {
		case r == '්' || r == '்' || r == '\u200d' || r == '\u200c' || r == 'ஃ':
		case r == 'ං':
			add("n")
		case r == 'ඃ':
			add("h")
		case r == 'ෘ' || r == 'ෲ' || r == 'ඍ' || r == 'ඎ':
			// කෘ is said "kru"
			if n := len(out); n > 0 && out[n-1] == vowel {
				out = out[:n-1]
			}
			add("ra")
		case r == 'ற' && i > 1 && runes[i-1] == '்' && (runes[i-2] == 'ற' || runes[i-2] == 'ன'):
			// காற்று is said "kaatru", என்று is said "endru"
			if runes[i-2] == 'ற' {
				out = out[:len(out)-1]
			}
			add("tra")
		case letters[r] != "":
			add(letters[r])
			muted := next(1) == '්' || next(1) == '்'
			if muted && letters[r] == "y" {
				out = out[:len(out)-1] // a closing ය් is heard as a vowel
				add("a")
			} else if !muted {
				add("a")
			}
		case unicode.IsMark(r):
			// A vowel sign. The consonant before it already added its vowel.
		case unicode.IsDigit(r):
			out = append(out, r)
		default:
			add("a") // a letter that is a vowel by itself
		}
	}
	return out
}

var latinPairs = map[string]string{
	"th": "t", "dh": "d", "sh": "s", "ch": "c", "kh": "k", "gh": "gh", "bh": "b", "jh": "j", "ph": "f",
	"zh": "l", "wh": "v", "ck": "k", "ce": "sa", "ci": "sa", "cy": "sa",
}

var latinLetters = map[rune]string{
	'b': "b", 'c': "k", 'd': "d", 'f': "f", 'g': "g", 'h': "h", 'j': "j", 'k': "k", 'l': "l", 'm': "m", 'n': "n",
	'p': "p", 'q': "k", 'r': "r", 's': "s", 't': "t", 'v': "v", 'w': "v", 'x': "ks", 'y': "y", 'z': "s",
}

func isLatinVowel(r rune) bool {
	return strings.ContainsRune("aeiouæáéíóúāēīōūäëïöü", r)
}

func latin(runes []rune) []rune {
	var out []rune
	for i := 0; i < len(runes); i++ {
		r := runes[i]
		if i+1 < len(runes) {
			pair := string(runes[i : i+2])
			// After n the g is silent for us, but its h may be a real one: Singhala.
			if pair == "gh" && (i == 0 || runes[i-1] != 'n') {
				out = append(out, 'g')
				i++
				continue
			}
			if s, ok := latinPairs[pair]; ok && pair != "gh" {
				out = append(out, []rune(s)...)
				i++
				continue
			}
		}
		beforeVowel := i+1 < len(runes) && isLatinVowel(runes[i+1])
		switch {
		case isLatinVowel(r), r == 'y' && !beforeVowel:
			out = append(out, vowel)
		case r == 'h' && !beforeVowel:
			// "ah" and "oh" are only long vowels
		case latinLetters[r] != "":
			out = append(out, []rune(latinLetters[r])...)
		case unicode.IsDigit(r) || unicode.IsLetter(r):
			out = append(out, r)
		}
	}
	return out
}
