<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class FileAsset extends Model {
    protected $table = 'file_assets';
    public $incrementing = false;
    protected $keyType = 'string';
    public $timestamps = false;
    protected $guarded = [];
    protected function casts(): array { return ['uploaded_at' => 'datetime']; }
}
