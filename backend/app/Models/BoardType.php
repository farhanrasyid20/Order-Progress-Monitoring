<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class BoardType extends Model {
    public $incrementing = false;
    protected $keyType = 'string';
    protected $fillable = ['id', 'name', 'category', 'flute_type', 'status'];
}
