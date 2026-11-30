BEGIN TRY

BEGIN TRAN;

-- CreateSchema
IF NOT EXISTS (SELECT * FROM sys.schemas WHERE name = N'dbo') EXEC sp_executesql N'CREATE SCHEMA [dbo];';

-- CreateTable
CREATE TABLE [dbo].[users] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [username] NVARCHAR(64) NOT NULL,
    [password_hash] NVARCHAR(255) NOT NULL,
    [session_version] INT NOT NULL CONSTRAINT [users_session_version_df] DEFAULT 0,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [users_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    [updated_at] DATETIME2 NOT NULL,
    CONSTRAINT [users_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [users_username_key] UNIQUE NONCLUSTERED ([username])
);

-- CreateTable
CREATE TABLE [dbo].[cards] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [type] NVARCHAR(16) NOT NULL CONSTRAINT [cards_type_df] DEFAULT 'basic',
    [front_md] NVARCHAR(max) NOT NULL,
    [back_md] NVARCHAR(max) NOT NULL,
    [state] NVARCHAR(16) NOT NULL CONSTRAINT [cards_state_df] DEFAULT 'new',
    [ease] FLOAT(53) NOT NULL CONSTRAINT [cards_ease_df] DEFAULT 2.5,
    [interval_days] INT NOT NULL CONSTRAINT [cards_interval_days_df] DEFAULT 0,
    [repetitions] INT NOT NULL CONSTRAINT [cards_repetitions_df] DEFAULT 0,
    [next_review] DATETIME2,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [cards_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    [updated_at] DATETIME2 NOT NULL,
    [deleted_at] DATETIME2,
    CONSTRAINT [cards_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[card_reviews] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [card_id] UNIQUEIDENTIFIER NOT NULL,
    [rating] INT NOT NULL,
    [response_ms] INT,
    [reviewed_at] DATETIME2 NOT NULL CONSTRAINT [card_reviews_reviewed_at_df] DEFAULT CURRENT_TIMESTAMP,
    [interval_before] INT NOT NULL,
    [interval_after] INT NOT NULL,
    CONSTRAINT [card_reviews_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [cards_state_next_review_idx] ON [dbo].[cards]([state], [next_review]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [card_reviews_card_id_reviewed_at_idx] ON [dbo].[card_reviews]([card_id], [reviewed_at]);

-- AddForeignKey
ALTER TABLE [dbo].[card_reviews] ADD CONSTRAINT [card_reviews_card_id_fkey] FOREIGN KEY ([card_id]) REFERENCES [dbo].[cards]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH

