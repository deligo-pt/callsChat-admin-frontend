/**
 * `app-info-parser` ships no types. Only its self-contained browser build is
 * imported, lazily, by `features/appReleases/apkParser.ts`, which narrows the
 * result itself — so `unknown` is all this needs to promise.
 */
declare module 'app-info-parser/dist/app-info-parser.min.js' {
  const AppInfoParser: unknown
  export default AppInfoParser
}
