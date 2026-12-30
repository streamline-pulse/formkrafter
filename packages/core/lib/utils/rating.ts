/** How many stars a rating field shows: `configs.stars`, from 2 to 10; 5 when it is not set. */
export const ratingStars = (configs: Record<string, unknown> | undefined): number => {
    const stars = Math.round(Number(configs?.stars));
    return stars >= 2 ? Math.min(10, stars) : 5;
};
