# opens Draft's file in real Word, reports what Word sees, exports a PDF and re-saves a copy
$d = (Resolve-Path "$PSScriptRoot\out").Path; $w = New-Object -ComObject Word.Application; $w.Visible = $false; $w.DisplayAlerts = 0
try { $x = $w.Documents.Open("$d\doc.docx", $false, $true)
"pages $($x.ComputeStatistics(2)) paras $($x.Paragraphs.Count) notes $($x.Footnotes.Count) tables $($x.Tables.Count) pics $($x.InlineShapes.Count) tocs $($x.TablesOfContents.Count) links $($x.Hyperlinks.Count) lists $($x.Lists.Count) firstDiff $($x.Sections[1].PageSetup.DifferentFirstPageHeaderFooter)"
"footer: $($x.Sections[1].Footers[1].Range.Text) | header: $($x.Sections[1].Headers[1].Range.Text)"
"h1: $($x.Styles['Heading 1'].Font.Name) $($x.Styles['Heading 1'].Font.Size) normal: $($x.Styles['Normal'].Font.Name) $($x.Styles['Normal'].Font.Size)"
$x.ExportAsFixedFormat("$d\word.pdf", 17); $x.SaveAs2("$d\byword.docx", 16); $x.Close($false) } catch { "FAILED $_" } finally { $w.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($w) }
