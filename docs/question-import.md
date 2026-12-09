# Importing questions from a spreadsheet

Use File > Import questions (CSV). Each row of the sheet becomes its own question slide, added after the last slide. In Excel or Google Sheets, save or download the sheet as CSV. Tab-separated text works too.

The first row names the columns. Order and capitalization don't matter.

| Column | What goes in it |
| --- | --- |
| Type | `MC` (one answer), `MR` (several answers), `TF` (true/false), `FIB` (typed text), `NUM` (typed number) |
| Question | The question. For FIB and NUM, put `___` where the blank goes, or leave it out and the blank goes at the end. |
| Choices | MC and MR only: the choices, separated by `\|`. You can also use separate columns named `Choice 1`, `Choice 2` and so on. |
| Answer | MC: the right choice, as its text or its number (1 is the first choice). MR: several answers, separated by `\|`. TF: `True` or `False`. FIB: every accepted answer, separated by `\|`. NUM: a number, or a range such as `10..20`. |
| Correct feedback | Optional. |
| Incorrect feedback | Optional. |

Example:

```csv
Type,Question,Choices,Answer,Correct feedback
MC,Which of these is a phishing sign?,Urgent request for a password|A note from IT on the intranet,1,Right. Urgency is a classic sign.
TF,You should report suspicious email.,,True,
FIB,Forward suspicious mail to ___,,security@example.com,
NUM,How many days do you have to report?,,1..3,
```

Rows that can't be read are skipped. The import then lists each one by its row number and says why it was skipped.
