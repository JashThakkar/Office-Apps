# a document built inside real Word, the way other people's files look
$d = (Resolve-Path "$PSScriptRoot\out").Path; $w = New-Object -ComObject Word.Application; $w.Visible = $false; $w.DisplayAlerts = 0
try { $x = $w.Documents.Add(); $s = $w.Selection
function P($t, $st) { $s.Style = $x.Styles[$st]; $s.TypeText($t); $s.TypeParagraph() }
P 'Quarterly plan' 'Title'; P 'Goals' 'Heading 1'; P 'Plain words in the default style.' 'Normal'
$s.Font.Bold = 1; $s.TypeText('Bold '); $s.Font.Bold = 0; $s.Font.Color = 255; $s.Font.Size = 16; $s.TypeText('red big'); $s.Font.Reset(); $s.TypeText(' then plain'); $s.TypeParagraph()
$s.Range.ListFormat.ApplyBulletDefault(); $s.TypeText('First'); $s.TypeParagraph(); $s.Range.ListFormat.ListIndent(); $s.TypeText('Deeper'); $s.TypeParagraph(); $s.Range.ListFormat.ListOutdent(); $s.TypeText('Second'); $s.TypeParagraph(); $s.Range.ListFormat.RemoveNumbers()
$s.Range.ListFormat.ApplyNumberDefault(); $s.TypeText('Num one'); $s.TypeParagraph(); $s.TypeText('Num two'); $s.TypeParagraph(); $s.Range.ListFormat.RemoveNumbers()
P 'Details' 'Heading 2'; $t = $x.Tables.Add($s.Range, 3, 3); $t.Style = 'Table Grid'; $t.Cell(1,1).Range.Text = 'Name'; $t.Cell(2,2).Range.Text = 'Mid'; $t.Cell(3,1).Merge($t.Cell(3,2)); $t.Cell(3,1).Range.Text = 'Wide'; [void]$s.EndKey(6)
$s.TypeText('With a note'); $fn = $x.Footnotes.Add($s.Range); $fn.Range.Text = 'Word note'; $s.TypeText(' and '); [void]$x.Hyperlinks.Add($s.Range, 'https://example.com/', '', '', 'a link'); [void]$s.EndKey(6); $s.TypeParagraph()
$s.ParagraphFormat.Alignment = 1; $s.TypeText('Centered'); $s.TypeParagraph(); $s.ParagraphFormat.Alignment = 0; $s.InsertBreak(7); P 'Next page' 'Heading 1'
[void]$x.Sections[1].Footers[1].PageNumbers.Add(1); $x.Sections[1].Headers[1].Range.Text = 'Company header'; $x.PageSetup.Orientation = 0; $x.PageSetup.LeftMargin = 90
$r = $x.Range(0,0); $r.InsertParagraphBefore(); [void]$x.TablesOfContents.Add($x.Range(0,0), $true, 1, 3)
$x.TrackRevisions = $true; [void]$s.EndKey(6); $s.TypeText('Inserted text'); $f = $x.Content.Find; [void]$f.Execute('Plain words', $false,$false,$false,$false,$false,$true,0,$false,'Edited words',1); $x.TrackRevisions = $false
$x.SaveAs2("$d\native.docx", 16); $x.ExportAsFixedFormat("$d\native-word.pdf", 17); $x.Close($false); 'made' } catch { "FAILED $_ $($_.InvocationInfo.ScriptLineNumber)" } finally { $w.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($w) }
