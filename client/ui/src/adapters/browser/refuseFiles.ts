/** The page takes no files: over it they get the unavailable cursor, and one let go there doesn't open in its place (DUB-171). */
export function refuseFiles(): () => void {
  const over = (e: DragEvent) => {
    if (!e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "none";
  };
  addEventListener("dragover", over);
  return () => removeEventListener("dragover", over);
}
