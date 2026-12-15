export function isCyrillicName(name: string) {
  return name.split('-').every((part) =>
    /^\p{L}+$/u.test(part) && !/\P{Script=Cyrillic}/u.test(part),
  );
}
