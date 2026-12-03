const { test, expect, openPage, pager, token } = require('./support/pixiv');
const { mockFollowing } = require('./support/search');

function novelBody(legacy) {
    const card = `<div>
        <div><a href="/novel/show.php?id=1"><img src="/cover.jpg"></a></div>
        <div><div>
            <div><h3><a href="/novel/show.php?id=1">Seed title</a></h3></div>
            <div><a class="gtm-novel-searchpage-result-user" href="/users/1"><img src="/avatar.png"></a>
                <a class="gtm-novel-searchpage-result-user" href="/users/1">Author</a></div>
            <div><div><div></div><div><p>Description</p></div><div><span>1 字</span></div></div>
                <button><svg width="24" height="24"><path/><path/></svg></button></div>
        </div></div>
    </div>`;
    return legacy ? `<section><ul><li>${card}</li></ul>${pager}</section>`
        : `<div data-ga4-label="works_content"><div><div class="col-span-1">${card}</div></div></div>${pager}`;
}

function novel(id, bookmarkCount, changes = {}) {
    return { id: String(id), title: 'Novel ' + id, bookmarkCount, userId: '3', userName: 'Writer',
        url: '/cover.jpg', profileImageUrl: '/author.png', description: '<b>Opening</b>',
        textCount: 12345, tags: ['cat', 'R-18'], ...changes };
}

for (const [layout, path] of [['网格', '/search?q=cat&type=novel&p=2&work_lang=ja'],
    ['列表', '/tags/cat/novels?p=2&work_lang=ja']]) {
    test('小说' + layout + '跨页排序、筛选、系列、标签及翻页', async ({ page }) => {
        const following = await mockFollowing(page);
        const pages = [];
        await page.route('**/ajax/search/novels/cat?**', route => {
            const params = new URL(route.request().url()).searchParams;
            pages.push(params.get('p'));
            expect(params.get('work_lang')).toBe('ja');
            const data = params.get('p') === '2' ? [
                novel(10, 15), novel(11, 14), novel(12, 50, { userId: '72' }),
            ] : [novel(13, 80, { bookmarkData: { id: '9' } }), novel(14, 31, { seriesId: '123', seriesTitle: 'Series' })];
            return route.fulfill({ json: { body: { novel: { data } } } });
        });
        await openPage(page, { path, body: novelBody(layout === '列表'), settings: {
            enableNovelSort: true, novelPageCount: 2, novelFavFilter: 15, novelHideFavorite: true, novelHideFollowed: true,
        } });
        await expect(page.locator('.pns-title')).toHaveText(['Novel 14', 'Novel 10']);
        expect(pages).toEqual(['2', '3']);
        expect(following).toContain('hide/0');
        await expect(page.locator('.pns-series').first()).toHaveAttribute('href', '/novel/series/123');
        await expect(page.locator('.pns-series').last()).toBeHidden();
        await expect(page.locator('.pns-text-count').first()).toHaveText('12,345 字');
        await expect(page.locator('.pns-tag-list a').first()).toHaveAttribute('href', '/search?q=cat&type=novel&work_lang=ja');
        await expect(page.locator('.pns-desc b').first()).toHaveText('Opening');
        await expect(page.locator('.pns-title').first()).toHaveAttribute('href', '/novel/show.php?id=14');
        await expect(page.locator('.pns-title').first()).toHaveAttribute('target', '_blank');
        await expect(page.locator('.pns-bookmark-count')).toHaveText(['31', '15']);
        await expect(page.locator('.pp-prevPage')).toHaveAttribute('href', /[?&]p=1&/);
        await page.locator('#pp-nextPage-fixed').click();
        await expect(page).toHaveURL(/[?&]p=4&/);
    });
}

test('小说某一页请求失败后继续处理；可添加和删除收藏', async ({ page }) => {
    await page.route('**/ajax/search/novels/cat?**', route => {
        if (new URL(route.request().url()).searchParams.get('p') === '1') return route.fulfill({ status: 503 });
        return route.fulfill({ json: { body: { novel: { data: [novel(10, 5)] } } } });
    });
    await page.route('**/ajax/novels/bookmarks/add', route => {
        expect(route.request().headers()['x-csrf-token']).toBe(token);
        expect(route.request().postDataJSON()).toMatchObject({ novel_id: '10', restrict: 0 });
        return route.fulfill({ json: { error: false, body: '901' } });
    });
    await page.route('**/ajax/novels/bookmarks/delete', route => {
        expect(route.request().postDataJSON()).toMatchObject({ book_id: '901' });
        return route.fulfill({ json: { error: false } });
    });
    await openPage(page, { path: '/tags/cat/novels', body: novelBody(false), settings: { enableNovelSort: true, novelPageCount: 2 } });
    const like = page.locator('.pns-like');
    await expect(page.locator('.pp-prevPage')).toBeHidden();
    await expect(page.locator('.pns-title')).toHaveText('Novel 10');
    await like.click();
    await expect(like).toHaveAttribute('bookmark-id', '901');
    await like.click();
    await expect(like).not.toHaveAttribute('bookmark-id');
});

// 真实搜索页中系列作品的标题区有两层容器，系列名和标题都在内层 <a> 上；
// 按收藏排序后系列作品常常排在第一，模板就会取自这种卡片
function seriesCard() {
    return `<div class="col-span-1">
        <div>
            <div>
                <div><div><a class="gtm-novel-searchpage-result-cover" href="/novel/show.php?id=1"><div><div><img src="/cover.jpg"></div></div></a></div></div>
            </div>
            <div>
                <div>
                    <div>
                        <div><a class="gtm-novel-searchpage-result-series-title" href="/novel/series/100">Series name</a></div>
                        <div><div><a class="gtm-novel-searchpage-result-title" href="/novel/show.php?id=1">Seed title</a></div></div>
                    </div>
                    <div><a class="gtm-novel-searchpage-result-user" href="/users/1"><img src="/avatar.png"></a>
                        <a class="gtm-novel-searchpage-result-user" href="/users/1">Author</a></div>
                    <div>
                        <div>
                            <ul><span><a>tag</a></span></ul>
                            <div><div>Description</div></div>
                            <div><div><span>1 字</span><span>1 分钟</span><span><span><div><span><svg><path/><path/></svg></span><span>1</span></div></span></span></div></div>
                        </div>
                        <div><button><svg><path/><path/></svg></button></div>
                    </div>
                </div>
            </div>
        </div>
    </div>`;
}

test('系列作品排在第一时仍能完成排序', async ({ page }) => {
    await page.route('**/ajax/search/novels/cat?**', route => {
        const data = [
            novel(20, 500, { seriesId: '777', seriesTitle: 'Real series' }),
            novel(21, 100),
        ];
        return route.fulfill({ json: { body: { novel: { data } } } });
    });
    await openPage(page, {
        path: '/search?q=cat&type=novel', body: `<div data-ga4-label="works_content"><div>${seriesCard()}</div></div>${pager}`,
        settings: { enableNovelSort: true, novelPageCount: 1 },
    });
    await expect(page.locator('#loading')).toHaveCount(0);
    await expect(page.locator('.pns-title')).toHaveText(['Novel 20', 'Novel 21']);
    await expect(page.locator('.pns-title').first()).toHaveAttribute('href', '/novel/show.php?id=20');
    await expect(page.locator('.pns-desc').first()).toHaveCSS('overflow', 'hidden');
    await expect(page.locator('.pns-series').first()).toHaveText('Real series');
    await expect(page.locator('.pns-series').first()).toHaveAttribute('href', '/novel/series/777');
    await expect(page.locator('.pns-series').last()).toBeHidden();
});

// “以系列为单位显示”（gs=1）时卡片结构不同：系列名即标题，单篇卡片才带标签和收藏按钮
function seriesGroupCard({ series = true, tags = false } = {}) {
    const href = series ? '/novel/series/100' : '/novel/show.php?id=201';
    return `<div class="col-span-1">
        <div>
            <div><a class="gtm-novel-searchpage-series-result-cover" href="${href}"><img src="/cover.jpg"></a></div>
            <div>
                <div><div>R-18</div></div>
                <div><a class="gtm-novel-searchpage-series-result-title" href="${href}"><div class="charcoal-text-ellipsis">Series A</div></a></div>
                <div><a class="gtm-novel-searchpage-series-result-user" href="/users/3"><div><img src="/avatar.png"></div></a>
                    <a class="gtm-novel-searchpage-series-result-user" href="/users/3"><span>Writer</span></a></div>
                ${tags ? '<div><span><a class="gtm-novel-searchpage-series-result-tag" href="/tags/cat/novels">cat</a></span></div>' : ''}
                <div><div class="charcoal-text-ellipsis">Description</div></div>
                <div>${series ? '<span>共3话</span>' : ''}<span>1 字</span><span>1 分钟</span><span><span><div><span><svg><path/><path/></svg></span><span>1</span></div></span></span></div>
                ${tags ? '<div><button><svg><path/><path/></svg></button></div>' : ''}
            </div>
        </div>
    </div>`;
}

function seriesGroupItem(overrides) {
    return {
        id: '100', title: 'Series A', isOneshot: false, bookmarkCount: 500, episodeCount: 3,
        cover: { urls: { '240mw': '/cover.jpg' } }, tags: ['cat'], userId: '3', userName: 'Writer',
        profileImageUrl: '/author.png', caption: 'Series description', textLength: 12345,
        ...overrides,
    };
}

test('以系列为单位显示时按收藏排序并整合多页', async ({ page }) => {
    const requests = [];
    await page.route('**/ajax/search/novels/cat?**', route => {
        const params = new URL(route.request().url()).searchParams;
        requests.push({ gs: params.get('gs'), p: params.get('p') });
        let data = [];
        if (params.get('p') === '1') {
            data = [seriesGroupItem({ bookmarkCount: 100 })];
        } else if (params.get('p') === '2') {
            data = [
                seriesGroupItem({ id: '200', title: 'Series B', bookmarkCount: 900, episodeCount: 12, xRestrict: 2, publishedReadingTime: 600, readingTime: 60 }),
                seriesGroupItem({ id: '0', novelId: '201', title: 'One shot', isOneshot: true, bookmarkCount: 300, tags: ['one-shot'], xRestrict: 0, publishedReadingTime: 120 }),
            ];
        }
        return route.fulfill({ json: { body: { novel: { data } } } });
    });
    await openPage(page, {
        path: '/search?q=cat&type=novel',
        body: `<div data-ga4-label="works_content"><div>${seriesGroupCard()}</div></div>${pager}`,
        settings: { enableNovelSort: true, novelPageCount: 2 },
    });
    await expect(page.locator('#loading')).toHaveCount(0);
    await expect(page.locator('.pns-title')).toHaveText(['Series B', 'One shot', 'Series A']);
    expect(requests).toEqual([{ gs: '1', p: '1' }, { gs: '1', p: '2' }]);
    await expect(page.locator('.pns-title').first()).toHaveAttribute('href', '/novel/series/200');
    await expect(page.locator('.pns-title').nth(1)).toHaveAttribute('href', '/novel/show.php?id=201');
    await expect(page.locator('.pns-bookmark-count')).toHaveText(['900', '300', '100']);
    await expect(page.locator('.pns-episode').first()).toHaveText('共12话');
    await expect(page.locator('.pns-episode').nth(1)).toBeHidden();
    await expect(page.locator('.pns-episode').last()).toHaveText('共3话');
    await expect(page.locator('.pns-restriction:visible')).toHaveText('R-18G');
    await expect(page.locator('.pns-reading-time:visible')).toHaveText(['10 分钟', '2 分钟']);
    await expect(page.locator('.pns-tag-list a')).toHaveText('one-shot');
    await expect(page.getByRole('button', { name: '收藏', exact: true })).toHaveCount(1);
});

test('首屏只有单篇时，跨页系列保留话数且单篇可切换收藏', async ({ page }) => {
    await page.route('**/ajax/search/novels/cat?**', route => {
        const pageNumber = new URL(route.request().url()).searchParams.get('p');
        const data = pageNumber === '1'
            ? [seriesGroupItem({ id: '0', novelId: '201', title: 'One shot', isOneshot: true, bookmarkCount: 0, xRestrict: 1 })]
            : [seriesGroupItem({ id: '200', title: 'Series B', bookmarkCount: 900, episodeCount: 12 })];
        return route.fulfill({ json: { body: { novel: { data } } } });
    });
    await page.route('**/ajax/novels/bookmarks/add', route => {
        expect(route.request().headers()['x-csrf-token']).toBe(token);
        expect(route.request().postDataJSON()).toMatchObject({ novel_id: '201', restrict: 0 });
        return route.fulfill({ json: { error: false, body: '901' } });
    });
    await page.route('**/ajax/novels/bookmarks/delete', route => {
        expect(route.request().postDataJSON()).toMatchObject({ book_id: '901' });
        return route.fulfill({ json: { error: false } });
    });
    await openPage(page, {
        path: '/search?q=cat&type=novel',
        body: `<div data-ga4-label="works_content"><div>${seriesGroupCard({ series: false, tags: true })}</div></div>${pager}`,
        settings: { enableNovelSort: true, novelPageCount: 2 },
    });
    await expect(page.locator('.pns-title')).toHaveText(['Series B', 'One shot']);
    await expect(page.locator('.pns-episode:visible')).toHaveText('共12话');
    await expect(page.locator('.pns-bookmark-count:visible')).toHaveText('900');
    await expect(page.locator('.pns-restriction:visible')).toHaveText('R-18');
    const like = page.getByRole('button', { name: '收藏', exact: true });
    await expect(like).toHaveAttribute('aria-pressed', 'false');
    await like.press('Enter');
    await expect(like).toHaveAttribute('aria-pressed', 'true');
    await like.click();
    await expect(like).toHaveAttribute('aria-pressed', 'false');
});

for (const grouped of [false, true]) {
    test('小说' + (grouped ? '分组' : '网格') + '全部被筛掉时结束加载并显示提示', async ({ page }) => {
        await page.route('**/ajax/search/novels/cat?**', route => {
            const data = grouped ? [seriesGroupItem({ bookmarkCount: 5 })] : [novel(21, 5)];
            return route.fulfill({ json: { body: { novel: { data } } } });
        });
        const body = grouped
            ? `<div data-ga4-label="works_content"><div>${seriesGroupCard()}</div></div>${pager}`
            : novelBody(false);
        await openPage(page, {
            path: '/search?q=cat&type=novel',
            body,
            settings: { enableNovelSort: true, novelPageCount: 1, novelFavFilter: 10 },
        });
        await expect(page.locator('#loading')).toHaveCount(0);
        const works = page.locator('[data-ga4-label="works_content"]');
        await expect(works.locator('.pns-empty')).toBeVisible();
        await expect(works.locator('.pns-empty')).toHaveText('没有符合条件的小说');
        await expect(works.locator('.col-span-1:visible')).toHaveCount(0);
    });
}
