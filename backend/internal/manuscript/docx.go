// Package manuscript writes a story as a Word document, so that writers always have
// their own copy, in a form an editor or a printer can use.
package manuscript

import (
	"archive/zip"
	"bufio"
	"bytes"
	"encoding/xml"
	"io"
	"strings"
	"unicode"

	"aetha-backend/internal/content"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/extension"
	extast "github.com/yuin/goldmark/extension/ast"
	"github.com/yuin/goldmark/text"
)

type Chapter struct{ Title, Markdown string }

type Story struct {
	Title, Author string
	Chapters      []Chapter
}

const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`

const packageRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`

const documentRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`

const wordNS = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"`

// Nirmala UI comes with Windows and has both Sinhala and Tamil letters. Where it is
// missing, Word picks another font that has them.
const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ` + wordNS + `><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:eastAsia="Georgia" w:cs="Nirmala UI"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="320" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="2400" w:after="120"/><w:jc w:val="center"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="52"/><w:szCs w:val="52"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/></w:pPr><w:rPr><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:pageBreakBefore/><w:spacing w:before="480" w:after="240"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="34"/><w:szCs w:val="34"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="567" w:right="567"/></w:pPr><w:rPr><w:i/><w:iCs/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="SceneBreak"><w:name w:val="Scene Break"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/></w:pPr></w:style>
</w:styles>`

const documentStart = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document ` + wordNS + `><w:body>`

const documentEnd = `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`

// WriteDocx writes the story, one chapter per page. A story or poem in one part has no
// heading of its own under the title. The text goes straight into the compressed file, so
// a long story does not fill the memory.
func WriteDocx(w io.Writer, story Story) error {
	archive := zip.NewWriter(w)
	for _, part := range [][2]string{
		{"[Content_Types].xml", contentTypes},
		{"_rels/.rels", packageRels},
		{"word/_rels/document.xml.rels", documentRels},
		{"word/styles.xml", styles},
	} {
		file, err := archive.Create(part[0])
		if err != nil {
			return err
		}
		if _, err := io.WriteString(file, part[1]); err != nil {
			return err
		}
	}

	file, err := archive.Create("word/document.xml")
	if err != nil {
		return err
	}
	body := bufio.NewWriter(file) // remembers an error until Flush
	body.WriteString(documentStart)
	paragraph(body, "Title", run(story.Title, format{}))
	paragraph(body, "Subtitle", run(story.Author, format{}))
	for _, chapter := range story.Chapters {
		if len(story.Chapters) > 1 || chapter.Title != story.Title {
			paragraph(body, "Heading1", run(chapter.Title, format{}))
		}
		writeMarkdown(body, chapter.Markdown)
	}
	body.WriteString(documentEnd)
	if err := body.Flush(); err != nil {
		return err
	}
	return archive.Close()
}

type format struct{ bold, italic, strike bool }

var parser = goldmark.New(goldmark.WithParser(content.NewParser()), goldmark.WithExtensions(extension.Strikethrough)).Parser()

func writeMarkdown(out *bufio.Writer, markdown string) {
	source := content.Source(markdown)
	var blocks func(parent ast.Node, style string)
	blocks = func(parent ast.Node, style string) {
		for node := parent.FirstChild(); node != nil; node = node.NextSibling() {
			switch block := node.(type) {
			case *ast.Paragraph:
				paragraph(out, style, inline(block, source, format{}))
			case *ast.Heading:
				paragraph(out, "Heading2", inline(block, source, format{}))
			case *ast.ThematicBreak:
				paragraph(out, "SceneBreak", run("* * *", format{}))
			case *ast.Blockquote:
				blocks(block, "Quote")
			case *ast.HTMLBlock:
				// Readers never see raw HTML either.
			default:
				blocks(node, style)
			}
		}
	}
	blocks(parser.Parse(text.NewReader(source)), "")
}

func inline(parent ast.Node, source []byte, f format) string {
	var out strings.Builder
	for node := parent.FirstChild(); node != nil; node = node.NextSibling() {
		switch n := node.(type) {
		case *ast.Text:
			out.WriteString(run(unescape(n.Segment.Value(source)), f))
			if n.SoftLineBreak() || n.HardLineBreak() {
				out.WriteString("<w:r><w:br/></w:r>")
			}
		case *ast.String:
			out.WriteString(run(string(n.Value), f))
		case *ast.Emphasis:
			inner := f
			if n.Level >= 2 {
				inner.bold = true
			} else {
				inner.italic = true
			}
			out.WriteString(inline(n, source, inner))
		case *extast.Strikethrough:
			inner := f
			inner.strike = true
			out.WriteString(inline(n, source, inner))
		case *ast.AutoLink:
			out.WriteString(run(string(n.Label(source)), f))
		case *ast.RawHTML:
		default:
			out.WriteString(inline(node, source, f))
		}
	}
	return out.String()
}

// unescape undoes the backslashes Markdown needs before punctuation.
func unescape(segment []byte) string {
	var out bytes.Buffer
	for i := 0; i < len(segment); i++ {
		if segment[i] == '\\' && i+1 < len(segment) && segment[i+1] < 0x80 && unicode.IsPunct(rune(segment[i+1])) {
			i++
		}
		out.WriteByte(segment[i])
	}
	return out.String()
}

func paragraph(out *bufio.Writer, style, runs string) {
	out.WriteString("<w:p>")
	if style != "" {
		out.WriteString(`<w:pPr><w:pStyle w:val="` + style + `"/></w:pPr>`)
	}
	out.WriteString(runs)
	out.WriteString("</w:p>")
}

func run(s string, f format) string {
	if s == "" {
		return ""
	}
	var props string
	if f.bold {
		props += "<w:b/><w:bCs/>"
	}
	if f.italic {
		props += "<w:i/><w:iCs/>"
	}
	if f.strike {
		props += "<w:strike/>"
	}
	// Word lays out Sinhala and Tamil correctly only when a run is marked "complex script".
	if strings.IndexFunc(s, func(r rune) bool { return unicode.In(r, unicode.Sinhala, unicode.Tamil) }) >= 0 {
		props += "<w:cs/>"
	}
	if props != "" {
		props = "<w:rPr>" + props + "</w:rPr>"
	}
	var escaped bytes.Buffer
	_ = xml.EscapeText(&escaped, []byte(s)) // also replaces characters XML cannot hold
	return "<w:r>" + props + `<w:t xml:space="preserve">` + escaped.String() + "</w:t></w:r>"
}
