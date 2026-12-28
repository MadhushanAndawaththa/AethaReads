package database

import (
	"errors"
	"log"

	"aetha-backend/migrations"

	"github.com/golang-migrate/migrate/v4"
	"github.com/golang-migrate/migrate/v4/database/postgres"
	"github.com/golang-migrate/migrate/v4/source/iofs"
	"github.com/jmoiron/sqlx"
)

// RunMigrations applies the embedded SQL migrations. It refuses to start on a
// dirty schema: forcing past a half-applied migration risks losing data, so a
// person has to look at it (see DEPLOY.md, "A migration failed").
func RunMigrations(db *sqlx.DB) {
	driver, err := postgres.WithInstance(db.DB, &postgres.Config{})
	if err != nil {
		log.Fatalf("migration driver error: %v", err)
	}
	source, err := iofs.New(migrations.FS, ".")
	if err != nil {
		log.Fatalf("migration source error: %v", err)
	}
	m, err := migrate.NewWithInstance("iofs", source, "aetha_db", driver)
	if err != nil {
		log.Fatalf("migration setup error: %v", err)
	}

	if version, dirty, err := m.Version(); err == nil && dirty {
		log.Fatalf("migration %d is marked dirty; repair the schema by hand before restarting", version)
	}
	if err := m.Up(); err != nil && !errors.Is(err, migrate.ErrNoChange) {
		log.Fatalf("migration failed: %v", err)
	}
	version, _, _ := m.Version()
	log.Printf("migrations at version %d", version)
}
