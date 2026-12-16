CREATE TABLE `exercise_details` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`aliases` text NOT NULL,
	`description_en` text,
	`description_it` text,
	`description_es` text,
	`video_url` text,
	`gif_url` text,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
