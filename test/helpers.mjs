import {createAcademy as createRaw,balancedQuestions} from '../backend.mjs';
import {createHash} from 'node:crypto';
export {balancedQuestions};
export const templateImage='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
// Existing scenarios use explicit per-course fixtures. Publication tests use the raw factory.
export function createAcademy(options){const app=createRaw(options),config=JSON.parse(app.database.prepare('SELECT data FROM content WHERE id=1').get().data),data=JSON.stringify({template:templateImage,nameX:50,nameY:40}),version=createHash('sha256').update(data).digest('hex');for(const c of config.courses)app.database.prepare('INSERT OR IGNORE INTO course_certificates VALUES (?,?,?)').run(c.id,data,version);return app}
