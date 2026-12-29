import { DataSource } from 'typeorm';

import { databaseOptions, entities, migrations } from './typeorm-options.js';

export { databaseOptions, entities, migrations };

export default new DataSource({
  ...(databaseOptions() as ConstructorParameters<typeof DataSource>[0]),
  entities,
  migrations,
});
