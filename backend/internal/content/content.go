// Package content turns author-written Markdown into the safe HTML readers see.
package content

import (
	"bytes"
	"regexp"
	"strings"
	"unicode"

	"github.com/microcosm-cc/bluemonday"
	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/extension"
	"github.com/yuin/goldmark/parser"
	"github.com/yuin/goldmark/renderer/html"
	"github.com/yuin/goldmark/util"
)

// NewParser reads the part of Markdown that stories need: headings, quotes, scene
// breaks and emphasis. The rest does harm to text that comes from Word or a phone. It
// turns an indented paragraph into a block of code, dialogue that starts with a dash
// into a bulleted list and a paragraph with --- under it into a heading. It drops a line
// such as "[Amma]: come" as the definition of a link, and makes a link of "[Amma](softly)".
// Looking for links also takes minutes in a text with many brackets. A web address in the
// text still becomes a link.
func NewParser() parser.Parser {
	return parser.NewParser(
		parser.WithBlockParsers(
			util.Prioritized(parser.NewThematicBreakParser(), 200),
			util.Prioritized(parser.NewATXHeadingParser(), 600),
			util.Prioritized(parser.NewBlockquoteParser(), 800),
			util.Prioritized(parser.NewHTMLBlockParser(), 900),
			util.Prioritized(parser.NewParagraphParser(), 1000),
		),
		parser.WithInlineParsers(
			util.Prioritized(parser.NewCodeSpanParser(), 100),
			util.Prioritized(parser.NewAutoLinkParser(), 300),
			util.Prioritized(parser.NewRawHTMLParser(), 400),
			util.Prioritized(parser.NewEmphasisParser(), 500),
		),
	)
}

var indent = regexp.MustCompile(`(?m)^[ \t\x{a0}\x{3000}]+`)

// Source prepares a chapter for the parser. Spaces before a line mean nothing here:
// they are the first-line indent of a Word file, or were typed to centre a line.
func Source(markdown string) []byte {
	paragraphs := strings.Split(indent.ReplaceAllString(strings.ReplaceAll(markdown, "\r\n", "\n"), ""), "\n\n")
	for i, paragraph := range paragraphs {
		if countMarks(paragraph) > maxMarks {
			paragraphs[i] = escapeMarks.Replace(paragraph)
		}
	}
	return []byte(strings.Join(paragraphs, "\n\n"))
}

// The parser compares all marks for emphasis in a paragraph with each other. A chapter
// made of them would keep the server busy for a minute, so with more marks than anybody
// needs in one paragraph, they are ordinary letters.
const maxMarks = 2000

var escapeMarks = strings.NewReplacer(`\`, `\\`, `*`, `\*`, `_`, `\_`, `~`, `\~`)

func countMarks(paragraph string) int {
	count := 0
	var previous byte
	for i := 0; i < len(paragraph); i++ {
		if c := paragraph[i]; c != previous && (c == '*' || c == '_' || c == '~') {
			count++
		}
		previous = paragraph[i]
	}
	return count
}

// Raw HTML in the source is dropped by goldmark (WithUnsafe is not set) and the
// output is sanitised again, so a chapter can never carry script to a reader.
// Hard wraps keep every line break: most authors paste from Word or a phone.
var md = goldmark.New(
	goldmark.WithParser(NewParser()),
	goldmark.WithExtensions(extension.Strikethrough, extension.Linkify),
	goldmark.WithRendererOptions(html.WithHardWraps()),
)

var policy = func() *bluemonday.Policy {
	p := bluemonday.NewPolicy()
	p.AllowElements("p", "br", "hr", "em", "strong", "del", "blockquote", "h2", "h3", "h4", "code")
	p.AllowStandardURLs()
	p.AllowAttrs("href").OnElements("a")
	p.RequireNoFollowOnLinks(true)
	p.AddTargetBlankToFullyQualifiedLinks(true)
	return p
}()

// Render converts Markdown to sanitised HTML.
func Render(source string) string {
	var buf bytes.Buffer
	if err := md.Convert(Source(source), &buf); err != nil {
		return ""
	}
	return policy.Sanitize(buf.String())
}

// WordCount counts words in Sinhala, Tamil and Latin text. Markdown markers such
// as "***" or "#" are not words.
func WordCount(source string) int {
	count := 0
	for _, field := range strings.Fields(source) {
		if strings.IndexFunc(field, func(r rune) bool { return unicode.IsLetter(r) || unicode.IsDigit(r) }) >= 0 {
			count++
		}
	}
	return count
}
