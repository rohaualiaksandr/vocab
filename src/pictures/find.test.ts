import { describe, expect, it } from 'vitest'
import { parseUnsplash, parseWikimedia, pollinationsChoice } from './find.ts'

describe('поиск картинок', () => {
  it('берёт фото из Викисклада и отбрасывает не-картинки', () => {
    const choices = parseWikimedia({
      query: {
        pages: {
          a: {
            title: 'File:Red Apple.jpg',
            imageinfo: [
              {
                thumburl: 'https://upload.wikimedia.org/thumb/apple.jpg',
                url: 'https://upload.wikimedia.org/apple.jpg',
                descriptionurl: 'https://commons.wikimedia.org/wiki/File:Red_Apple.jpg',
                extmetadata: {
                  Artist: { value: '<a href="https://example.com">Ada</a>' },
                  LicenseShortName: { value: 'CC BY 4.0' },
                },
              },
            ],
          },
          b: {
            title: 'File:Notes.pdf',
            imageinfo: [{ thumburl: 'https://upload.wikimedia.org/notes.pdf', url: 'https://upload.wikimedia.org/notes.pdf' }],
          },
        },
      },
    })
    expect(choices).toEqual([
      {
        id: 'File:Red Apple.jpg',
        thumbUrl: 'https://upload.wikimedia.org/thumb/apple.jpg',
        fullUrl: 'https://upload.wikimedia.org/thumb/apple.jpg',
        credit: 'Ada, CC BY 4.0',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:Red_Apple.jpg',
      },
    ])
  })

  it('подписывает фотографа Unsplash', () => {
    expect(
      parseUnsplash({
        results: [
          {
            id: 'abc',
            urls: { small: 'https://images.unsplash.com/small', regular: 'https://images.unsplash.com/regular' },
            user: { name: 'Ada', links: { html: 'https://unsplash.com/@ada' } },
            links: { html: 'https://unsplash.com/photos/abc' },
          },
        ],
      }),
    ).toEqual([
      {
        id: 'abc',
        thumbUrl: 'https://images.unsplash.com/small',
        fullUrl: 'https://images.unsplash.com/small',
        credit: 'Photo by Ada on Unsplash',
        pageUrl: 'https://unsplash.com/@ada',
      },
    ])
  })

  it('собирает адрес рисунка Pollinations из слова', () => {
    expect(pollinationsChoice('apple', 'a round fruit', 7).fullUrl).toBe(
      'https://image.pollinations.ai/prompt/A%20clear%20photo%20of%20apple%3A%20a%20round%20fruit?width=512&height=512&seed=7',
    )
  })
})
