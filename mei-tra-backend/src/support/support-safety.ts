/** A narrow additional guard for the product scope. Intake itself is never discarded. */
export function safeSupportContent(text: string): boolean {
  return ![
    /(?:how to|instructions for|step.by.step).{0,80}(?:kill|suicide|explosive|sexual abuse)/is,
    /(?:未成年|子供).{0,40}(?:性的|裸の写真)/s,
    /(?:爆弾|殺害|自傷).{0,40}(?:作り方|方法|手順)/s,
  ].some((rule) => rule.test(text));
}
