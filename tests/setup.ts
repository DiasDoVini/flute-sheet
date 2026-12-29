// The existing suites assert Portuguese text, so they run in pt-BR.
// English (the app default) is covered in tests/i18n.test.ts.
import { setLang } from '../src/i18n';

setLang('pt-BR', false);
