# DUB-215: Bugs in finding characters and lines

Jakub, 1 Jan 2027: "All obvious bugs can be listed at once and ill accept them in batches." This is the accepted batch from
the bug hunt's "Video processing" list, with its numbers: V1 to V11, V13 to V15, V17 to V19 and V24 to V26.

Nothing on the screen changes and no default does. New projects and Regenerate get the better lines; lines found before
stay as they are.

| Bug | What was wrong | Now |
| --- | --- | --- |
| V1 | With music, one sentence was written over and over in place of what was said | That stretch is heard again without the text before it |
| V2 | Made-up text ("Thank you.") where nobody speaks | Left out |
| V3 | A short reply went to whoever asked | It goes to who it clearly sounds like |
| V4 | A subtitle's dashes were in the text, two people in one line | A dash starts a line and is left out |
| V5 | Japanese, Chinese and Thai were one line however long | Each letter has its time, so lines end where sentences do |
| V6 | With a number of characters given, one person could be two and two people one | The ones who clearly sound the same are joined first |
| V7 | Without full stops everybody was one line | A pause ends a sentence there |
| V8 | The next person's words stayed with the one before when a full stop was missed | A change of voice at a pause parts them |
| V9 | The room around a line went 1 s into somebody else's speech | 0.3 s at most. There is no setting for it |
| V10 | A line ran on over silence or music | A word ends where its voice does |
| V11 | Regenerate threw all lines away when it found none | The old ones stay. There is no message for it |
| V13 | "I'm", "down" and "my jail." were three lines | An unfinished sentence goes on after a pause of up to twice the one in the settings |
| V14 | "Mr." counted as the end of a sentence for who speaks | It doesn't |
| V15 | Dots over silence were lines | Left out |
| V17 | The cut between two lines of one person fell on a word | It falls in the pause |
| V18 | The room was added to the last word's start, which could cut it | It is added to where the voice ends |
| V19 | Some settings made lines of more than 500 letters, which can't be saved | They are cut at their longest pause |
| V24 | "Just'cause" | "Just 'cause" |
| V25 | A part that ends inside a word got a made-up word there | Up to 2 s after it are heard too, where the video has them |
| V26 | Polish tags like "(śmiech)" and tags stuck to a word were left in the text | They are sounds, as the English ones are |

Waiting for Jakub, so not here: the setting for V9, the message for V11, V12, V16 and V20 to V23.
