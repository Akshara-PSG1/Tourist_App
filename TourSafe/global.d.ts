// Ambient module declarations for packages without bundled types in this project.
declare module "@radix-ui/react-slot" {
  import * as React from "react";
  export const Slot: React.FC<any>;
}

declare module "class-variance-authority" {
  export function cva(...args: any[]): any;
  export type VariantProps<T> = any;
}
