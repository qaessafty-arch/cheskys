/** A board beside its controls: stacked on phones, side by side when wide or when the screen is short. */
export const boardPage = 'mx-auto grid max-w-7xl grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,min(46rem,calc(100dvh-11.5rem)))_minmax(20rem,28rem)] lg:gap-6 short:grid-cols-[calc(100dvh-9rem)_minmax(0,1fr)] short:gap-x-28';
export const boardColumn = 'mx-auto w-full max-w-[calc(100dvh-15rem)] space-y-3 lg:max-w-[min(46rem,calc(100dvh-11.5rem))] short:max-w-none';

/** A game: the board between the two players, with everything else beside it. `deep` is the 3D board, which takes the room there is. */
export const gamePage = (deep: boolean) => `mx-auto grid ${deep ? 'max-w-[120rem] lg:grid-cols-[minmax(0,1fr)_22rem]' : 'max-w-7xl lg:grid-cols-[minmax(0,min(46rem,calc(100dvh-16.5rem)))_minmax(20rem,28rem)]'} grid-cols-1 items-start gap-3 lg:gap-6 short:grid-cols-[auto_minmax(0,1fr)]`;
export const gameBoard = (deep: boolean) => `w-full short:mx-0 short:grid short:w-auto short:max-w-none short:grid-cols-[calc(100dvh-5rem)_8rem] short:grid-rows-[auto_1fr_auto] short:gap-x-3 ${deep ? '' : 'mx-auto max-w-[calc(100dvh-17.25rem)] lg:max-w-none'}`;
export const gameStage = (deep: boolean) => (deep ? 'max-sm:-mx-2 h-[min(100vw,calc(100dvh-19rem))] lg:h-[calc(100dvh-13.5rem)] short:h-[calc(100dvh-5rem)]' : 'aspect-square w-full');
