"""Load the fonts used in the model label and the review plate."""
import os

from PIL import ImageFont


def chinese_font(default_name, size):
    font_path = os.environ.get('CUIPI_FONT') or default_name
    try:
        return ImageFont.truetype(font_path, size)
    except OSError as exc:
        raise OSError(f'无法加载字体 {font_path}。请将 CUIPI_FONT 设为本机中文字体文件的完整路径。') from exc
