# DUB-133: Two people talking quickly are two characters

Jakub, 25 Dec: "Polish language is not really well detected. The model could not find out the differences between the
two characters even though the difference is very noticible."

His clip: 65.6 s, two men, 2 people and Polish chosen (Automatic also picks Polish and writes the same words).

## What went wrong

The diarization heard nearly the whole clip as one voice, quick exchanges included ("Kolec?" "Bolec."), and the middle
of Cezary's last speech as the second. Finding lines started from those two voices: 2 were asked for and 2 were there,
so nothing was regrouped, and each sentence was compared with two wrong voices. Asking for 3 people didn't help.

It's how the app used the voices, not the language: the same happens in English. The voice print model does tell Polish
people apart a little less well than English ones (equal error rate on pieces of 0.7 to 3.5 s: 8.4% against 4.4%), and
so do the four others tried (7.3% to 12.2% in Polish), so it stays.

## Fix

`detect::by_voice` replaces `one_voice_per_person`, `group_voices` and `by_sentence`:

- The diarization only says where a voice changes inside a sentence. Whose voice it is, it no longer decides.
- Each sentence gets a voice print. The sentences are joined into the number of people given (Ward's method, as in
  DUB-61, longer sentences counting more), then each goes to the person it's most like, over and over until none moves.
- Without a number: the most people, up to 10, who are all less than 0.55 alike and each speak 2 s or more.
- Sentences under 0.4 s go with the sentence closest in time. Laughs and sighs go to who they sound like, and don't
  make a person of their own.

## A missed sentence end

Sometimes Whisper misses the end of a sentence where somebody else starts to talk, and both people were one sentence. So
a sentence is also listened to in parts, cut at its pauses (0.12 s or more, 0.7 s or more on each side). A part is
somebody else's only when it sounds clearly more like them (0.2 more alike than the sentence's own person). The people
themselves are still found from whole sentences, so they are the same as without this.

Similar voices, Shortest speaking time, Pause that starts a new line, Maximum line time and Maximum line length mean
what they did, with the same defaults.

## Measured

Conversations put together from recordings of the European Parliament (VoxPopuli, CC0; the real voice models, made-up
word times). Words on the right person, with the number of people given, before this task and after its first version:

| Conversations | Before | After |
|---|---|---|
| Polish, clean, 5 | 96.6% | 98.1% |
| English, clean, 5 | 85.8% | 98.3% |
| Polish over film music, 2 to 6 people, 6 | 81.5% | 97.6% |
| English over film music, 2 to 6 people, 6 | 92.7% | 98.7% |

Without and with the parts, each conversation three times: as it is, and twice with sentence edges moved by up to 0.2 s
and one sentence end in ten lost. Right for each person, averaged, so somebody who says little counts as much:

| Conversations | Number given: without | with | Automatic: without | with |
|---|---|---|---|---|
| Polish, clean, 5 | 90% | 99% | 72% | 77% |
| English, clean, 5 | 91% | 98% | 91% | 98% |
| Polish over film music, 6 | 90% | 94% | 79% | 82% |
| English over film music, 6 | 91% | 97% | 88% | 93% |
| Polish, one talks nearly all the time, 12 | 91% | 94% | 76% | 76% |
| English, one talks nearly all the time, 12 | 92% | 94% | 84% | 86% |
| Saul Shows Mesa Verde (English film, 9 people) | 87% | 87% | 86% | 86% |

Still weak: automatic with a person who says little, and real film where the people change with small shifts in the
sentence times: on Jakub's clip, beam search or no starting text put many lines with the wrong person. The parts don't
change that. With today's settings only "Kolec?" and "Stolec?" are wrong there, and giving the number helps.

Tried and left out:

- Moving each sentence's edges to the quietest moment within 0.3 s, so small shifts wouldn't matter. It looked good in
  the made-up conversations, which have a clean gap between people. Real film has none: on Saul it moved nearly every
  edge by about 0.15 s and lost 5 points, and on Jakub's clip five more sentences went to the wrong person.
- Moving them only to a real pause close by: no better than leaving them.
- Finding the people from the parts instead of whole sentences (Saul worse), other weights for long sentences, several
  starting groups with the best fit picked, and moving single sentences for the best fit (all no better or worse).

## The words

Words wrong in 4 minutes of Polish from 35 people over film music (numbers written as digits count as wrong):

| | Download | Words wrong |
|---|---|---|
| Whisper large-v3-turbo, as it is now | 574 MB | 9.1% |
| The same, no starting text | | 9.3% |
| The same, Polish starting text | | 9.5% |
| The same, beam search of 5 | | 10.0% |
| Whisper large-v3 (q5_0), roughly 3 times slower | 1081 MB | 10.4% |
| Parakeet TDT 0.6b v3 (int8) | 672 MB | 13.4% |

The first five are too close to call. So the model and its settings stay: none of these writes Polish better. This is clear
speech, not film slang; on Jakub's clip the settings didn't correct his names and slang either, and the two other models weren't
tried on it.
