// What is in the pictures: a scene of Sintel (© copyright Blender Foundation | durian.blender.org, CC BY 3.0).
import type { Script } from "../../client/ui/src/ports";

export const CODE = "KXR-428";
export const PROJECT = "Sintel and the shaman";

const line = (id: string, character: string, startMs: number, endMs: number, text: string) => ({ id, character, startMs, endMs, text });
export const script: Script = {
  characters: [{ id: "shaman", name: "Shaman", colour: "#FFA36B" }, { id: "sintel", name: "Sintel", colour: "#F57BBE" }, { id: "scales", name: "Scales", colour: "#4FD6BE" }],
  lines: [
    line("1", "shaman", 6_950, 9_400, "This blade has a dark past."),
    line("2", "shaman", 11_560, 14_250, "It has shed much innocent blood."),
    line("3", "shaman", 17_750, 20_900, "You're a fool for traveling alone, so completely unprepared."),
    line("4", "shaman", 21_300, 23_150, "You're lucky your blood's still flowing."),
    line("5", "sintel", 24_850, 25_900, "Thank you."),
    line("6", "shaman", 27_350, 31_500, "So, what brings you to the land of the gatekeepers?"),
    line("7", "sintel", 35_050, 36_600, "I'm searching for someone."),
    line("8", "shaman", 37_600, 40_900, "Someone very dear? A kindred spirit?"),
    line("9", "sintel", 43_300, 44_700, "A dragon."),
    line("10", "shaman", 48_750, 51_000, "A dangerous quest for a lone hunter."),
    line("11", "sintel", 52_900, 55_100, "I've been alone for as long as I can remember."),
    line("12", "scales", 82_150, 84_800, "Squeak?"),
    line("13", "scales", 88_300, 89_200, "Squeak!"),
    line("14", "scales", 92_350, 93_100, "Grrr."),
  ],
};
