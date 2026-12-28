package content

import "strings"

// Correction is a change a reader suggested. Before and After are the words around
// it, which tell two identical places in a chapter apart.
type Correction struct {
	Original, Suggestion, Before, After string
}

// Apply makes the change in a chapter's Markdown. Readers select text as it is shown,
// without the markers for bold or italic, so those are looked past. It reports false
// when the place cannot be found for certain: then the writer has to do it by hand.
func (c Correction) Apply(source string) (string, bool) {
	src := []rune(source)
	shown, position := visible(src)
	original := []rune(c.Original)
	if len(original) == 0 {
		return source, false
	}

	best, bestScore, tied := -1, -1, false
	before, after := []rune(c.Before), []rune(c.After)
	for at := 0; at+len(original) <= len(shown); at++ {
		if string(shown[at:at+len(original)]) != c.Original {
			continue
		}
		score := commonSuffix(shown[:at], before) + commonPrefix(shown[at+len(original):], after)
		if score > bestScore {
			best, bestScore, tied = at, score, false
		} else if score == bestScore {
			tied = true
		}
	}
	if best < 0 || tied {
		return source, false
	}

	// Change only the letters that differ, so that formatting around them survives.
	suggestion := []rune(c.Suggestion)
	head := commonPrefix(original, suggestion)
	tail := commonSuffix(original[head:], suggestion[head:])
	from, to := best+head, best+len(original)-tail
	start := len(src)
	if from < len(shown) {
		start = position[from]
	}
	end := start
	if to > from {
		end = position[to-1] + 1
		if end-start != to-from {
			return source, false // a marker sits inside the words that change
		}
	} else if from > 0 {
		start = position[from-1] + 1
		end = start
	}
	return string(src[:start]) + string(suggestion[head:len(suggestion)-tail]) + string(src[end:]), true
}

// visible drops the Markdown markers that do not show in the finished text, and says
// where in the source each remaining letter is.
func visible(src []rune) (shown []rune, position []int) {
	for i, r := range src {
		switch {
		case r == '*' || r == '`' || r == '~':
			continue
		case r == '_' && !(i > 0 && i+1 < len(src) && isWordRune(src[i-1]) && isWordRune(src[i+1])):
			continue
		case r == '\\' && i+1 < len(src) && strings.ContainsRune("\\`*_{}[]()#+-.!~>|", src[i+1]):
			continue
		}
		shown = append(shown, r)
		position = append(position, i)
	}
	return shown, position
}

func isWordRune(r rune) bool {
	return r != ' ' && r != '\n' && r != '\t' && !strings.ContainsRune("*_`~.,;:!?\"'()[]", r)
}

func commonPrefix(a, b []rune) int {
	n := 0
	for n < len(a) && n < len(b) && a[n] == b[n] {
		n++
	}
	return n
}

func commonSuffix(a, b []rune) int {
	n := 0
	for n < len(a) && n < len(b) && a[len(a)-1-n] == b[len(b)-1-n] {
		n++
	}
	return n
}
