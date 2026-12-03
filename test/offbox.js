// Stands in for an off-box copy command (rclone, aws s3 cp...) in the tests: copies $BACKUP_FILE into $OFFBOX_DIR.
const fs = require('fs'), path = require('path'), f = process.env.BACKUP_FILE;
fs.copyFileSync(f, path.join(process.env.OFFBOX_DIR, path.basename(f)));
