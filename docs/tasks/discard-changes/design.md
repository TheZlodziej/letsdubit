# DUB-172: Discard changes

Jakub, 26 Dec, on the test app: "Leave without saving should say Discard changes".

The red button of "Leave without saving?" says **Discard changes** wherever the question is asked: Settings, the line editor, and closing the window. The question, its text, Keep editing and Save stay.

Then, on About in Settings: "The information icon in settings does not match the rest - the rest is hollow design so use this kind of icon." About has its own outline icon. The filled one stays where it marks a message.

Tests: `tests/ui/missing-buttons.test.tsx`.
