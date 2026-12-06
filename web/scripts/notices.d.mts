export const OUTPUT: string;
export const MODULES: string;
export function generate(): string;
export function shippedPackages(): {
  name: string;
  dir: string;
  kind: 'code' | 'font';
  version: string;
  license: string;
}[];
