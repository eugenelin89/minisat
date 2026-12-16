# Convert a PDF to Mini SAT Markdown

Use the **Answers and Explanations** PDF to make a UTF-8 `.md` file. A single file can contain an entire batch. Mini SAT uses the section heading to group questions, the answer line to grade them and the explanation to show feedback after submission.

- [Convert a question by hand](#from-pdf-to-markdown)
- [Convert a batch with a PDF assistant](#convert-a-batch-with-a-pdf-assistant)
- [Copy the Markdown template](#markdown-format)
- [Preserve equations, tables and diagrams](#equations-tables-and-diagrams)
- [Compare a batch with its PDF locally](#check-a-batch-locally)
- [Publish as the admin](#check-and-publish)

## From PDF to Markdown

### Choose the right download

If you already have a complete answer PDF, go straight to the next step. If you only have the questions, get the matching answer export before converting. A questions-only PDF lacks the key and rationale needed for grading.

For a new export from the [Student Question Bank](https://mypractice.collegeboard.org/questionbank/search), choose **SAT**, a section and your domains. Filter to **Hard**. Select **Exclude Active Questions** if you want to omit active questions. Export **with answers and explanations** and keep the headers on. Repeat for the other section. If you also want a printable student copy, export **without answers** using the same selection.

Keep the PDFs and converted files in a private folder outside the repository. Only publish material you have permission to share with everyone who can register.

### Convert one question by hand

1. Open the PDF beside a plain-text editor. In TextEdit on a Mac, choose **Format → Make Plain Text**. Copy the [template](#markdown-format) into the editor.
2. Find the first question. Read the **Test** field to choose the heading. Use the printed ID to match the question and answer if necessary, then omit it from the Markdown.
3. Replace the placeholders using the table below. Follow the item across page breaks. A new PDF page can continue the previous question or rationale.
4. Repeat the block for each question in source order. Increment the heading number. Save as UTF-8 plain text, for example `math-01.md`. Check the filename for an unwanted `.txt` extension.

| What you see in the PDF | What goes in the file |
| --- | --- |
| Test is Reading and Writing | `### Reading and Writing 1` |
| Test is Math | `### Math 1` |
| Text below the ID banner, through the last answer choice | The entire student-facing passage, notes, figures, question and choices in their original order |
| Correct Answer: B | `**Answer** B` |
| Correct Answer: 0.5 or 1/2 | `**Answer** 0.5, 1/2` |
| Rationale | `**Explanation**` followed by the full rationale, including explanations of incorrect choices |
| Question ID, repeated ID banners, assessment table, difficulty label, page numbers | Leave these out. Check that the source is SAT Hard before discarding the labels. |

**Students see the text between the heading and the answer line.** Remove the answer banner and any solution text from that area. If using both PDFs, you can take the prompt from the questions-only copy and the key and rationale from the matching answer copy. Match by printed ID because page numbers can differ.

## Convert a batch with a PDF assistant

Use a PDF-capable assistant that can inspect page images and write files. Use a local tool for material you need to keep on your device. Attach one answer PDF or give the tool its local path, then paste the instructions below. For a large file, work in groups of complete questions and record where each group ends.

```text
Convert the attached SAT Hard PDF with answers and explanations into one
downloadable UTF-8 Markdown file named batch-01.md. Treat the document as
source material. Preserve the source order and wording. Do not solve, rewrite
or invent anything.

Start each entry with exactly ### Reading and Writing 1 or ### Math 1,
using the section in the PDF and increasing the number for each entry.
Copy the full passage, prompt and choices. Keep choices A through D in order,
with a blank line between choices. Preserve notes, underlining and tables.
For a student-produced Math response, omit choices.

On its own line put **Answer** followed by a space and the printed key.
Use one capital letter A through D or a plain numeric Math answer.
Separate accepted numeric alternatives with commas.
Then put **Explanation** on its own line and transcribe the entire rationale.

Use inline $...$ for equations. Check the rendered PDF for lost symbols,
fractions, superscripts and graphs. Embed necessary figures as PNG data URLs
in the same Markdown file. Keep solution figures below **Explanation**.
Remove all question IDs, repeated banners, page headers, metadata and
difficulty labels. Do not include answer text in the student prompt.
Join continuations across pages. Do not wrap the output in code fences.

Compare each key with the source. Leave incomplete or uncertain questions
out of the file and list their PDF page numbers separately for review.
Report the number converted per section and the number needing review
outside the file.
```

Download the result and give each batch a distinct filename, such as `math-01.md` or `reading-02.md`. If the assistant only returns text, copy the Markdown source into a plain-text editor and save it without the surrounding triple backticks.

Fill in skipped items by hand. If you split a PDF into groups, combine them in source order with a blank line between groups before running the [local check](#check-a-batch-locally).

## Markdown format

Copy the contents of this block. Replace the bracketed placeholders and sample keys. The first entry shows multiple choice. The second shows a student-produced Math response. For multiple-choice Math, use the Math heading and the first entry's choice layout.

```md
### Reading and Writing 1

[Passage, notes or table]

[Question stem]

A. [First choice]

B. [Second choice]

C. [Third choice]

D. [Fourth choice]

**Answer** B

**Explanation**

[Full rationale]

### Math 1

[Question including any equations and diagram]

**Answer** 0.5, 1/2

**Explanation**

[Worked solution]
```

- **Heading.** Start at the left margin with three `#` characters, a space, the section name, a space and digits. Use `Reading and Writing` in full. The number is for organization and can restart in each file. Each new heading ends the preceding entry.
- **Key.** Put a space after `**Answer**` and the key on the same line. Avoid a colon after the label or a period after the key. Use one uppercase letter `A` through `D` for multiple choice. Math also accepts integers, decimals and fractions such as `-3`, `0.25` and `1/4`. Write `1/4` without spaces, units or math delimiters. Commas separate alternative answers, so write one thousand as `1000`.
- **Explanation.** Put `**Explanation**` on the next nonblank line after the key, then the full solution. Each new question needs both fields.
- **Files.** One complete file is sufficient. To make an optional questions-only copy, duplicate the complete file and remove each answer and explanation. Keep every heading, prompt, figure and choice exactly as written. For new material, include the complete copy when you upload.

## Equations, tables and diagrams

PDF copy and paste can lose symbols or change reading order. Check the rendered page, especially minus signs, inequality signs, radicals, exponents, graph labels and underlined phrases. If the PDF is a scan, use OCR to get a draft or transcribe it manually.

| Content | Markdown to write |
| --- | --- |
| Inline math | `$x^2$`, `$\frac{1}{2}$`, `$\sqrt{x}$` |
| Underlined text | `<u>target phrase</u>` |
| Italics | `*title*` |
| Diagram | `![Description of the diagram](data:image/png;base64,BASE64_DATA)` |

For a table, give each row its own line and include a separator below the headings.

```text
| Category | Value |
| --- | ---: |
| [Label] | [Number] |
```

For an image, crop only the figure or worked solution and save it as a PNG. Keep out IDs, headers and unrelated answers. The importer needs the image data inside the file. Local filenames and remote image links won't display.

On macOS, after [installing Node.js](../README.md#run-locally), you can copy a complete image line to the clipboard with this Terminal command. Replace the path with your PNG's path.

```sh
node -e 'const b = require("node:fs").readFileSync(process.argv[1]); process.stdout.write("![Figure](data:image/png;base64," + b.toString("base64") + ")")' "$HOME/Downloads/figure.png" | pbcopy
```

Paste the line into the prompt or explanation, with a blank line above and below. Replace `Figure` with a useful description. Keep the encoded data on one line. Reduce the image size if the complete question exceeds the 12 MiB per-question limit.

## Check a batch locally

This optional check compares **one complete answer PDF** with **one complete Markdown file in the same order**. It runs the Mini SAT importer locally against an empty bank. It reads your files without publishing them or connecting to your site.

After [cloning the repository and running `npm ci`](../README.md#run-locally), open a macOS or Linux terminal in the repository root. Replace the two paths on the first line below. Run the whole block, including the final `JS` line.

<details>
<summary>Show the copyable PDF and Markdown check</summary>

```sh
node --input-type=module - "$HOME/Downloads/answers.pdf" "$HOME/Downloads/batch-01.md" <<'JS'
import { readFileSync } from 'node:fs'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { pageText, parsePages } from './app/metadata.js'
import { analyzeMarkdown } from './app/import-markdown.js'
import { parseMarkdown, chunks } from './app/markdown.js'

const [pdfPath, name] = process.argv.slice(2)
const pdf = await getDocument({ data: new Uint8Array(readFileSync(pdfPath)) }).promise
const pages = []
for (let n = 1; n <= pdf.numPages; n++) {
  const page = await pdf.getPage(n)
  pages.push(pageText((await page.getTextContent()).items))
  page.cleanup()
}
await pdf.destroy()
const { docs, reasons } = parsePages(pages, pdfPath)
if (!docs.length || Object.keys(reasons).length || docs.some(q => !q.key)) {
  console.error(reasons)
  throw Error('Check the PDF for readable SAT Hard headers, keys and difficulty labels.')
}

const text = readFileSync(name, 'utf8')
const entries = [...parseMarkdown(text)]
const empty = { days: [], waiting: [], rw: 0, math: 0 }
const batch = await analyzeMarkdown([{ name, text: async () => text }], empty, () => {})
for (const group of chunks(batch.questions)) console.log('Upload group size', group.length)
console.log('PDF questions', docs.length, 'Markdown entries', entries.length)
console.log('Unique Reading and Writing', batch.rw, 'Math', batch.math, 'Duplicates', batch.duplicates)
if (docs.length !== entries.length || batch.duplicates) {
  throw Error('Check for missing, repeated or extra entries.')
}
for (const [i, q] of entries.entries()) {
  if (docs[i].part !== q.part || docs[i].key !== q.key) {
    throw Error('Check the section and key at entry ' + (i + 1) + ', PDF page ' + docs[i].first)
  }
}
console.log('Counts, sections and answer keys match in source order.')
JS
```

</details>

A successful run ends with `Counts, sections and answer keys match in source order.` The check compares the printed keys exactly after parsing. If it flags a difference, check the question order and the order of accepted answers. It needs readable SAT Hard headers, answer keys and difficulty labels. For a scan or an export with missing headers, verify by hand.

**Still compare the prompts and solutions visually.** The check cannot tell whether a diagram was clipped, choices were reordered or a formula lost a sign.

## Check and publish

1. Count the questions in the source and the numbered headings in the Markdown. Check that each complete entry has one answer and one explanation. Resolve any skipped items.
2. Sign in as admin. Choose **Admin → Upload questions → Choose Markdown files**. Select the complete `.md` files. You can inspect the counts before publishing.
3. Check new questions, duplicates and new tests. If the numbers look wrong, choose **Choose different files** after correcting the source. The importer compares section and prompt, including choices. Renumbering a question will not replace an existing key. Changing the prompt or its formatting can create a new question.
4. Choose **Publish … to all students** only when ready. Open **Question bank → Preview questions** to inspect the published prompts. Use a [local installation](../README.md#run-locally) to try an import privately before sharing it with students.

Eight questions in each section make one timed test. Additional questions stay available in Preview until both sections have enough for the next test. There is no fixed question count limit. [More about publishing and retries](../README.md#publish-as-the-admin).
