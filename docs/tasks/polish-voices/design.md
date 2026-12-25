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

## Measured

