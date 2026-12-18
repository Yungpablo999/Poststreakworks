// react-test-renderer ships without types (it comes with jest-expo). Only what the store-review
// render tests use is declared here.
declare module 'react-test-renderer' {
  import type { ReactElement, ElementType } from 'react';

  export interface ReactTestRendererJSON {
    type: string;
    props: Record<string, unknown>;
    children: (ReactTestRendererJSON | string)[] | null;
  }

  export interface ReactTestInstance {
    type: ElementType | string;
    props: Record<string, any>;
    findByType(type: ElementType): ReactTestInstance;
    findAllByType(type: ElementType): ReactTestInstance[];
    findAll(predicate: (node: ReactTestInstance) => boolean): ReactTestInstance[];
  }

  export interface ReactTestRenderer {
    toJSON(): ReactTestRendererJSON | ReactTestRendererJSON[] | null;
    update(element: ReactElement): void;
    unmount(): void;
    root: ReactTestInstance;
  }

  export function create(element: ReactElement): ReactTestRenderer;
  export function act(callback: () => void): void;
  export function act(callback: () => Promise<void>): Promise<void>;

  const TestRenderer: { create: typeof create; act: typeof act };
  export default TestRenderer;
}
