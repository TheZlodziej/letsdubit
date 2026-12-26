// Lets an import read a .yaml file as data, while building (the language files, DUB-181). The app itself has no YAML library.
import { parse } from "yaml";

export const yamlFiles = () => ({
  name: "yaml-files",
  transform(text: string, id: string) {
    return id.split("?")[0].endsWith(".yaml") ? { code: `export default ${JSON.stringify(parse(text))};`, map: null } : undefined;
  },
});
