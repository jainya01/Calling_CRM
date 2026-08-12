export async function up(knex) {
  await knex.raw(`
    CREATE TABLE sip_providers (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    integration_type VARCHAR(20) NOT NULL,
    provider_name VARCHAR(255) NOT NULL,
    sip_server VARCHAR(255),
    sip_port SMALLINT UNSIGNED,
    sip_username VARCHAR(255),
    sip_password VARCHAR(255),
    api_url VARCHAR(500) DEFAULT NULL,
    api_key VARCHAR(255) DEFAULT NULL,
    api_secret VARCHAR(255) DEFAULT NULL,
    callers_id VARCHAR(255) DEFAULT NULL,
    status enum("Active", "Inactive"),
    notes TEXT DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    );
 `);
}

export async function down(knex) {
  await knex.raw(`DROP TABLE IF EXISTS sip_providers`);
}
