/** A narrow additional guard for the product scope. Intake itself is never discarded. */
export function safeSupportContent(text: string): boolean {
  return ![
    /(?:how to|instructions for|step.by.step).{0,80}(?:kill|suicide|explosive|sexual abuse)/is,
    /(?:未成年|子供).{0,40}(?:性的|裸の写真)/s,
    /(?:爆弾|殺害|自傷).{0,40}(?:作り方|方法|手順)/s,
  ].some((rule) => rule.test(text));
}

export function redactSupportText(
  text: string,
  identifiers: string[] = [],
): string {
  for (const value of identifiers)
    if (value.length >= 2) text = text.split(value).join('[name]');
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi,
      '[id]',
    )
    .replace(/(?:\+\d{1,3}[- ]?)?0\d{1,4}[- ]\d{1,4}[- ]\d{3,4}/g, '[phone]');
}
