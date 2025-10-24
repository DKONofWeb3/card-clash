/*
  Warnings:

  - A unique constraint covering the columns `[matchId,seq]` on the table `MatchMove` will be added. If there are existing duplicate values, this will fail.

*/
-- DropForeignKey
ALTER TABLE `matchmove` DROP FOREIGN KEY `MatchMove_matchId_fkey`;

-- DropIndex
DROP INDEX `MatchMove_matchId_fkey` ON `matchmove`;

-- AlterTable
ALTER TABLE `match` ADD COLUMN `funded` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `matchmove` ADD COLUMN `hash` VARCHAR(191) NOT NULL DEFAULT '',
    ADD COLUMN `prevHash` VARCHAR(191) NULL,
    ADD COLUMN `seq` INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE INDEX `idx_match_seq` ON `MatchMove`(`matchId`, `seq`);

-- CreateIndex
CREATE UNIQUE INDEX `uniq_match_seq` ON `MatchMove`(`matchId`, `seq`);

-- AddForeignKey
ALTER TABLE `MatchMove` ADD CONSTRAINT `MatchMove_matchId_fkey` FOREIGN KEY (`matchId`) REFERENCES `Match`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
