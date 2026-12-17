// This file is required for Expo/React Native SQLite migrations - https://orm.drizzle.team/quick-sqlite/expo

import journal from './meta/_journal.json';
import m0000 from './0000_mighty_abomination.sql';
import m0001 from './0001_add_profile_headshot.sql';
import m0002 from './0002_closet_analysis_fingerprints.sql';
import m0003 from './0003_shocking_karma.sql';
import m0004 from './0004_wardrobe_audit.sql';
import m0005 from './0005_wardrobe_collections.sql';
import m0006 from './0006_garment_care_columns.sql';
import m0007 from './0007_wear_tracking.sql';
import m0008 from './0008_garment_care_tasks.sql';
import m0009 from './0009_care_schedule_and_overrides.sql';
import m0010 from './0010_professional_care_batch_lifecycle.sql';
import m0011 from './0011_wear_event_source_request_id.sql';
import m0012 from './0012_wear_declines.sql';

  export default {
    journal,
    migrations: {
      m0000,
m0001,
m0002,
m0003,
m0004,
m0005,
m0006,
m0007,
m0008,
m0009,
m0010,
m0011,
m0012
    }
  }
  