// faq.md is imported as text (esbuild --loader:.md=text in build:api)
declare module '*.md' {
  const text: string;
  export default text;
}
