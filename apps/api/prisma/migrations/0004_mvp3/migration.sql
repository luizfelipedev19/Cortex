BEGIN TRY

BEGIN TRAN;

-- AlterTable
ALTER TABLE [dbo].[topics] ADD [status_override] NVARCHAR(16);

-- AlterTable
ALTER TABLE [dbo].[tracks] ADD [exam_date] DATE,
[exam_question_count] INT,
[exam_time_limit_s] INT,
[pass_score] INT NOT NULL CONSTRAINT [tracks_pass_score_df] DEFAULT 720,
[score_max] INT NOT NULL CONSTRAINT [tracks_score_max_df] DEFAULT 1000,
[score_min] INT NOT NULL CONSTRAINT [tracks_score_min_df] DEFAULT 100,
[target_score] INT;

-- CreateTable
CREATE TABLE [dbo].[exams] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [track_id] UNIQUEIDENTIFIER NOT NULL,
    [mode] NVARCHAR(16) NOT NULL,
    [config_json] NVARCHAR(max) NOT NULL,
    [status] NVARCHAR(16) NOT NULL,
    [finish_reason] NVARCHAR(16),
    [time_limit_s] INT,
    [started_at] DATETIME2 NOT NULL,
    [resumed_at] DATETIME2,
    [elapsed_ms] INT NOT NULL CONSTRAINT [exams_elapsed_ms_df] DEFAULT 0,
    [finished_at] DATETIME2,
    [question_count] INT NOT NULL,
    [total_weight] INT NOT NULL,
    [scale_min] INT NOT NULL,
    [scale_max] INT NOT NULL,
    [pass_score] INT NOT NULL,
    [earned_weight] INT,
    [score_pct] FLOAT(53),
    [score_scaled] INT,
    [passed] BIT,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [exams_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    [updated_at] DATETIME2 NOT NULL,
    CONSTRAINT [exams_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[exam_questions] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [exam_id] UNIQUEIDENTIFIER NOT NULL,
    [position] INT NOT NULL,
    [question_id] UNIQUEIDENTIFIER NOT NULL,
    [question_version] INT NOT NULL,
    [weight] INT NOT NULL,
    [option_ids] NVARCHAR(1000) NOT NULL,
    [correct_option_ids] NVARCHAR(1000) NOT NULL,
    [domain_id] UNIQUEIDENTIFIER,
    [domain_name] NVARCHAR(200),
    [selected_option_ids] NVARCHAR(1000),
    [answered_at] DATETIME2,
    [flagged] BIT NOT NULL CONSTRAINT [exam_questions_flagged_df] DEFAULT 0,
    [is_correct] BIT,
    [card_id] UNIQUEIDENTIFIER,
    CONSTRAINT [exam_questions_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [exam_questions_exam_id_position_key] UNIQUE NONCLUSTERED ([exam_id],[position])
);

-- CreateTable
CREATE TABLE [dbo].[study_sessions] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [track_id] UNIQUEIDENTIFIER NOT NULL,
    [topic_id] UNIQUEIDENTIFIER,
    [started_at] DATETIME2 NOT NULL,
    [duration_s] INT NOT NULL,
    [study_day] DATE NOT NULL,
    [note] NVARCHAR(500),
    [created_at] DATETIME2 NOT NULL CONSTRAINT [study_sessions_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [study_sessions_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [exams_track_id_status_finished_at_idx] ON [dbo].[exams]([track_id], [status], [finished_at]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [study_sessions_track_id_study_day_idx] ON [dbo].[study_sessions]([track_id], [study_day]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [study_sessions_study_day_idx] ON [dbo].[study_sessions]([study_day]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [study_sessions_topic_id_idx] ON [dbo].[study_sessions]([topic_id]);

-- AddForeignKey
ALTER TABLE [dbo].[exams] ADD CONSTRAINT [exams_track_id_fkey] FOREIGN KEY ([track_id]) REFERENCES [dbo].[tracks]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[exam_questions] ADD CONSTRAINT [exam_questions_exam_id_fkey] FOREIGN KEY ([exam_id]) REFERENCES [dbo].[exams]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[exam_questions] ADD CONSTRAINT [exam_questions_question_id_fkey] FOREIGN KEY ([question_id]) REFERENCES [dbo].[questions]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[exam_questions] ADD CONSTRAINT [exam_questions_card_id_fkey] FOREIGN KEY ([card_id]) REFERENCES [dbo].[cards]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[study_sessions] ADD CONSTRAINT [study_sessions_track_id_fkey] FOREIGN KEY ([track_id]) REFERENCES [dbo].[tracks]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[study_sessions] ADD CONSTRAINT [study_sessions_topic_id_fkey] FOREIGN KEY ([topic_id]) REFERENCES [dbo].[topics]([id]) ON DELETE SET NULL ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH

