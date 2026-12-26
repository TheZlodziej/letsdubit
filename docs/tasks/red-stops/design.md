# DUB-180: Stop is red wherever it calls off work

Jakub, 26 Dec, about Stop on Result: "when it switches to stop button it should be daner/red button (because it's not desired action)" (DUB-176). Asked if Stop should also be red when it calls off making a project, downloading the models or moving a folder: "yeah".

- Projects: the Stop icon on a project being made or copied, and Stop in its menu. Delete stays alone after the divider.
- Models: the Stop icon in Settings and in the first setup. The download over what needs the models is red already (DUB-177).
- Settings: Stop while the Projects or Library folder is moved.

It's the red of Stop on Result and Local server; the icons get it as `tp danger`. Sizes and places stay. Stop that ends something as meant stays plain: the microphone test, and playing a take.

Test: `tests/ui/red-stops.test.tsx`.
