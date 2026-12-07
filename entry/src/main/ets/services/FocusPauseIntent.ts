/** Whole utterances only. Quoted commands, negation and mixed requests remain task input. */
export function isExplicitPauseRequest(input: string): boolean {
  const text = input.trim();
  return /^(?:(?:我现在什么都不想做|我(?:今天|现在)太累了)[，,。\s]*)?(?:请\s*)?(?:别(?:再)?催我|不要(?:再)?催我|别(?:再)?提醒我|不要(?:再)?提醒我|先不做了|先暂停(?:一下)?|暂停(?:陪伴)?)[。！!，,\s]*$/.test(text);
}
